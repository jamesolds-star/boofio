#!/usr/bin/env python3
"""Transcribe Ash clips locally, then compare their audible wording to the cue bank."""
import argparse
import csv
import difflib
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RECORDING_DIR = Path(__file__).resolve().parent
NAME = re.compile(r'(?:ash[-_])?([a-z]{3})[-_](\d{3})', re.I)
EXTENSIONS = {'.mp3','.wav','.ogg','.m4a','.flac'}
HOMOPHONES = {'tease':'tees'}
NUMBERS = dict(enumerate('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split()))


def read_cues(path):
    data = path.read_text(encoding='utf-8')
    if path.suffix != '.json':
        data = data.split('export const CUES =',1)[1].lstrip()
    rows,_ = json.JSONDecoder().raw_decode(data)
    return {row['id'].upper():row for row in rows}


def file_sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):
            h.update(block)
    return h.hexdigest()


def tokens(text):
    text=text.casefold().replace('’',"'")
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", text)


def compare(expected, heard, direction=''):
    ref,got = tokens(expected),tokens(heard)
    lengths = list(range(len(got)+1))
    for i,x in enumerate(ref,1):
        nx = [i]
        for j,y in enumerate(got,1):
            nx.append(min(lengths[j]+1,nx[j-1]+1,lengths[j-1]+int(x!=y)))
        lengths = nx
    edits = lengths[-1]
    diff = []
    for tag,i,j,a,b in difflib.SequenceMatcher(None,ref,got,autojunk=False).get_opcodes():
        if tag!='equal':
            diff.append({'type':tag,'expected':' '.join(ref[i:j]),'transcribed':' '.join(got[a:b])})
    d=tokens(direction)
    direction_matches=[]
    for i in range(len(d)-2):
        trigram=d[i:i+3]
        if any(got[j:j+3]==trigram for j in range(len(got)-2)) and not any(
                ref[j:j+3]==trigram for j in range(len(ref)-2)):
            direction_matches.append(' '.join(trigram))
    # Only unambiguous spelling conventions/homophones are given their own status.
    # Raw transcripts and edit counts always retain what the recognizer actually returned.
    canon=lambda words:[HOMOPHONES.get(w,NUMBERS.get(int(w),w) if w.isdecimal() and len(w)<4 else w) for w in words]
    wer=edits/max(len(ref),1)
    if not got or direction_matches:
        status='priority_listen'
    elif not edits:
        status='word_match'
    elif canon(ref)==canon(got):
        status='soundalike_or_number'
    elif wer>=.30 or edits>=5:
        status='priority_listen'
    else:
        status='listen'
    return {'status':status,'expected':expected,'transcript':heard,'words':len(ref),
            'word_edits':edits,'wer':round(wer,4),'diff':diff,'direction_overlap':direction_matches}


def atomic_json(path,data):
    temp = path.with_suffix(path.suffix+'.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    temp.replace(path)


def transcribe_batch(jobs,args,cache,cache_keys):
    if not jobs:return {}
    new={}
    with tempfile.TemporaryDirectory(prefix='ash-qa-') as tmp:
        work=Path(tmp);wavs=[]
        for cue,path,sha in jobs:
            wav=work/(cue+'.wav')
            subprocess.run(['ffmpeg','-nostdin','-hide_banner','-v','error','-y','-i',str(path),
                            '-vn','-map','0:a:0','-ac','1','-ar','16000','-c:a','pcm_s16le',str(wav)],check=True)
            wavs.append(wav)
        # One model load per batch. No reference transcript, stage direction or cue ID
        # is ever placed in a recognition prompt. Each WAV is a fresh ASR input.
        cmd=[str(args.cli),'-m',str(args.model),'-l','en','-t',str(args.threads),'-np','-otxt']
        if args.audio_context:cmd+=['-ac',str(args.audio_context)]
        for f in wavs:cmd+=['-f',str(f)]
        child=subprocess.run(cmd,capture_output=True,text=True)
        # Whisper writes a transcript as it finishes each input. If resource pressure
        # stops the child, retain safely completed earlier files and retry its last write.
        completed=sum(Path(str(wav)+'.txt').is_file() for wav in wavs)
        usable=max(0,completed-1) if child.returncode else len(jobs)
        for (cue,path,sha),wav in zip(jobs[:usable],wavs[:usable]):
            output=Path(str(wav)+'.txt')
            if not output.is_file():raise ValueError(f'Whisper omitted a transcript for {cue}')
            transcript=' '.join(output.read_text(encoding='utf-8').split())
            if file_sha(path)!=sha:raise ValueError(f'Audio file changed during recognition: {path}')
            row={'sha256':sha,**cache_keys,'transcript':transcript}
            atomic_json(cache/(cue+'.json'),row)
            new[cue]=row
        if child.returncode:
            raise RuntimeError(f'Whisper exited {child.returncode}: '+child.stderr[-2000:])
    return new


def inspect(args,cues,cache_keys):
    paths={}
    for p in sorted(args.audio.rglob('*')):
        match=NAME.fullmatch(p.stem)
        if not match or not p.is_file() or p.suffix.lower() not in EXTENSIONS:continue
        cue=match[1].upper()+'-'+match[2]
        if cue not in cues:raise ValueError('Clip outside this cue bank: '+cue)
        if cue in paths:raise ValueError('Multiple audio files for '+cue)
        paths[cue]=p
    if not paths:return []
    cache=args.report/'cache'; cache.mkdir(exist_ok=True,parents=True)
    known={};queue=[]
    for cue,path in paths.items():
        sha=file_sha(path);src=cache/(cue+'.json')
        if src.is_file():
            cached=json.loads(src.read_text(encoding='utf-8'))
            if cached.get('audio_context')==cache_keys.get('audio_context') and cached.get('sha256')==sha and all(cached.get(k)==v for k,v in cache_keys.items()):
                known[cue]=cached;continue
        queue.append((cue,path,sha))
    if queue:
        # Short batches make new completed transcripts available while further runs queue.
        # The jobs are independent; distribute one model across a few local CPU processes.
        jobs=[queue[i:i+args.batch] for i in range(0,len(queue),args.batch)]
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            for result in pool.map(lambda group:transcribe_batch(group,args,cache,cache_keys),jobs):
                known.update(result)
    rows=[]
    for cue in cues:
        if cue not in known:continue
        candidate=known[cue];script=cues[cue]
        rows.append({'id':cue,'filename':paths[cue].name,'sha256':candidate['sha256'],
                     **compare(script['text'],candidate['transcript'],script.get('direction',''))})
    # Strong evidence of a misplaced take belongs at the top of the listening queue.
    by_hash={}
    for row in rows:
        by_hash.setdefault(row['sha256'],[]).append(row['id'])
    editorial={key:tokens(cue['text']) for key,cue in cues.items()}
    for row in rows:
        row['same_audio_as']=[key for key in by_hash[row['sha256']] if key!=row['id']]
        row['possible_other_cue']=''
        if row['same_audio_as']:
            row['status']='priority_listen'
        if row['wer']>.25 and row['transcript']:
            heard=tokens(row['transcript'])
            score,key=max(((difflib.SequenceMatcher(None,heard,target,autojunk=False).ratio(),key)
                           for key,target in editorial.items() if key!=row['id']),default=(0,''))
            if score>=.86:
                row['possible_other_cue']=key
                row['status']='priority_listen'
    status=dict(Counter(row['status'] for row in rows))
    results={'recognizer':'whisper.cpp English, independent of approved copy',**cache_keys,
            'expected_cues':len(cues),'audited_cues':len(rows),'missing':[cue for cue in cues if cue not in known],
            'counts':status,'takes':rows}
    atomic_json(args.report/'qa.json',results)
    dest=args.report/'qa.csv';temp=dest.with_suffix('.csv.tmp')
    with temp.open('w',encoding='utf-8',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['Cue','Listen status','Approved line','ASR transcript','Word errors','WER','Stage-direction overlap','Same audio as','Possible other cue','Edits','SHA256'])
        for r in rows:
            writer.writerow([r['id'],r['status'],r['expected'],r['transcript'],r['word_edits'],r['wer'],
                             ' / '.join(r['direction_overlap']),', '.join(r['same_audio_as']),r['possible_other_cue'],json.dumps(r['diff'],ensure_ascii=False),r['sha256']])
    temp.replace(dest)
    print(f"Audited {len(rows)}/{len(cues)}. {status}",flush=True)
    return rows


def main():
    ap=argparse.ArgumentParser(description=__doc__,epilog='Requires ffmpeg and whisper.cpp CLI with -otxt support; no remote API.')
    ap.add_argument('audio',type=Path)
    ap.add_argument('--bank',type=Path,default=RECORDING_DIR/'Ash_Cue_Bank.json',
                    help='Approved cue JSON with acting directions, or the game bank.mjs for a text-only check')
    ap.add_argument('--cli',type=Path,default=os.getenv('WHISPER_CPP_BIN') or shutil.which('whisper-cli'))
    ap.add_argument('--model',type=Path,default=os.getenv('WHISPER_MODEL'))
    ap.add_argument('--report',type=Path,required=True)
    ap.add_argument('--audio-context',type=int,default=0,help='Optional whisper.cpp audio context in 20 ms frames for short clips on memory-limited systems')
    ap.add_argument('--threads',type=int,default=3)
    ap.add_argument('--workers',type=int,default=1)
    ap.add_argument('--batch',type=int,default=6)
    args=ap.parse_args()
    if not args.audio.is_dir() or not shutil.which('ffmpeg'):ap.error('An audio directory and ffmpeg are required.')
    if not args.cli or not args.model or not args.cli.is_file() or not args.model.is_file():ap.error('Supply --cli and --model paths.')
    if min(args.threads,args.workers,args.batch)<1:ap.error('Threads, workers and batch size must be positive.')
    args.cli=args.cli.resolve();args.model=args.model.resolve();args.report.mkdir(parents=True,exist_ok=True)
    if not 0 <= args.audio_context <= 1500:ap.error('Audio context must be 0–1500 frames.')
    keys={'model_sha256':file_sha(args.model),'whisper_cli_sha256':file_sha(args.cli),'language':'en'}
    if args.audio_context:keys['audio_context']=args.audio_context
    rows=inspect(args,read_cues(args.bank),keys)
    if not rows:ap.error('No known cue-named recordings were found in this directory.')


if __name__=='__main__':main()
