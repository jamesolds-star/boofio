#!/usr/bin/env python3
"""Master approved ElevenLabs takes locally. Python 3.9+, FFmpeg with libmp3lame, and FFprobe.

Usage: python3 tools/ash-recording/master_ash.py /path/to/ID-named-raw-mp3s --preview Ash_Preview.mp3
Use --available while a batch is arriving. Default release mode requires every cue.
The raw folder is input only. The mastering process never submits a synthesis request.
"""
import argparse
from array import array
from concurrent.futures import ThreadPoolExecutor
import csv
import io
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
BANK = ROOT / 'richmond/src/ash/bank.mjs'
DEFAULT_AUDIO = ROOT / 'richmond/assets/ash'
DEFAULT_REPORT = ROOT / 'evidence/ash-mastering.json'
RATE = 44100
TARGET_LUFS = -21.5
MAX_DBTP = -1.5
PREENCODE_CEILING = -1.8
MASTER_VERSION = 'ash-slow-mono-v3'
SLOWEST_TEMPO = .72
PREVIEW_IDS = ('TEE-002', 'FLT-004', 'LIE-002', 'GRN-015', 'CRD-006')
PCM = ['-f','f32le','-ac','1','-ar',str(RATE)]
FF = ['ffmpeg','-nostdin','-hide_banner','-nostats','-threads','1','-filter_threads','1']

def run(command, pcm=None):
    result = subprocess.run(command, input=pcm, capture_output=True)
    if result.returncode:
        raise RuntimeError('Local audio command failed. ' + result.stderr.decode(errors='replace')[-700:])
    return result

def digest(data):
    return hashlib.sha256(data).hexdigest()

def decoded(source):
    return run(FF + ['-v','error','-xerror','-i',str(source),'-map','0:a:0','-vn'] + PCM + ['pipe:1']).stdout

def edges(pcm):
    samples = array('f')
    samples.frombytes(pcm)
    if struct.pack('=I',1) != struct.pack('<I',1):
        samples.byteswap()
    # Breath and fricative protection: retain any 10 ms block above either threshold,
    # then leave excess room on both ends. Never search for a cut within the line.
    hop = round(RATE * .010)
    rms2 = 10 ** (-57 / 10)
    peak = 10 ** (-46 / 20)
    def active(i):
        block = samples[i:i+hop]
        return bool(block) and (max(abs(x) for x in block) >= peak or
               sum(x*x for x in block) / len(block) >= rms2)
    first = next((i for i in range(0,len(samples),hop) if active(i)), None)
    if first is None:
        raise ValueError('Take contains no detectable speech-level signal')
    last = next(i for i in range(((len(samples)-1)//hop)*hop, -1, -hop) if active(i))
    start = max(0, first - round(.085 * RATE))
    end = min(len(samples), last + hop + round(.165 * RATE))
    return start, end

def measure(samples):
    result = run(FF + PCM + ['-i','pipe:0','-af','loudnorm=I=-20:LRA=11:TP=-1.5:print_format=json',
                 '-f','null','-'],samples)
    output = result.stderr.decode(errors='replace')
    values = json.loads(output[output.rindex('{'):output.rindex('}')+1])
    loud = float(values['input_i'])
    peak = float(values['input_tp'])
    if not all(math.isfinite(x) for x in (loud,peak)):
        raise ValueError('Nonfinite loudness or true peak reported')
    return loud,peak

def speed_choice(cue_id, words, seconds):
    source_wpm = words * 60 / seconds
    snap = words < 8
    lower, ceiling = (125,132) if snap else (115,122)
    # A few WPM of variety preserves the conversational rhythm between adjacent
    # quips. Never accelerate a deliberately lugubrious take.
    target = lower + int(hashlib.sha256(cue_id.encode()).hexdigest()[:4],16) % 7
    tempo = max(SLOWEST_TEMPO,target/source_wpm) if source_wpm>ceiling else 1.0
    return source_wpm, target, ceiling, round(tempo,6)

def choose_stretcher():
    filters=run(FF+['-filters']).stdout.decode(errors='replace')
    return 'rubberband' if re.search(r'\brubberband\s+A->A',filters) else 'atempo'

def stretch(pcm, tempo, engine):
    if tempo==1:return pcm
    if engine=='rubberband':
        filt=(f'rubberband=tempo={tempo:.6f}:pitch=1:formant=preserved:'
              'transients=mixed:detector=compound:phase=laminar:window=standard:pitchq=quality')
    else:
        filt=f'atempo={tempo:.6f}'
    result=run(FF+['-v','error']+PCM+['-i','pipe:0','-af',filt]+PCM+['pipe:1'],pcm).stdout
    predicted=len(pcm)/tempo
    if abs(len(result)-predicted)>max(RATE*4*.06,predicted*.012):
        raise ValueError('Unexpected time-stretcher duration')
    return result

def master_pcm(trimmed, gain):
    duration = len(trimmed)/(RATE*4)
    # Millisecond safety ramps affect only the protected outside edges.
    filt = f'volume={gain:.4f}dB,afade=t=in:d=0.002,afade=t=out:st={max(0,duration-.004):.7f}:d=0.004'
    return run(FF + ['-v','error'] + PCM + ['-i','pipe:0','-af',filt] + PCM + ['pipe:1'], trimmed).stdout

def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.'+path.name+'-', delete=False) as handle:
        temp=Path(handle.name)
        try:
            handle.write(data);handle.flush();os.fsync(handle.fileno())
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
    temp.chmod(0o644)
    temp.replace(path)

def encode(pcm, dest, title, bitrate):
    run(FF + ['-y','-v','error'] + PCM + ['-i','pipe:0','-map_metadata','-1','-c:a','libmp3lame',
        '-b:a',bitrate,'-ac','1','-ar',str(RATE),'-write_xing','1','-id3v2_version','3',
        '-metadata','title='+title,'-metadata','artist=Ash','-metadata','album=Putt Putt Give - Glasshouse Estate',
        '-f','mp3',str(dest)],pcm)

def playable_duration(path):
    res = run(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_name,channels,sample_rate',
               '-of','json',str(path)])
    data = json.loads(res.stdout)
    if len(data['streams']) != 1 or data['streams'][0] != {'codec_name':'mp3','sample_rate':str(RATE),'channels':1}:
        raise ValueError('Expected one 44.1 kHz mono MP3 audio stream')
    return math.ceil(float(data['format']['duration']) * 1000)

def master(cue, raw, target, previous, engine):
    cue_id = cue['id']
    source = raw / (cue_id+'.mp3')
    path = target / (Path(cue['file']).stem+'.mp3')
    source_bytes=source.read_bytes()
    h = digest(source_bytes)
    if previous and previous['raw_sha256']==h and path.exists() and previous['master_sha256']==digest(path.read_bytes()):
        path.chmod(0o644)
        return previous
    source_pcm = decoded(source)
    start,end = edges(source_pcm)
    cut = source_pcm[start*4:end*4]
    before_loud,before_peak = measure(cut)
    words = len(re.findall(r"[\w]+(?:['’][\w]+)*",cue['text'],re.UNICODE))
    source_wpm,target_wpm,pace_ceiling,tempo=speed_choice(cue_id,words,(end-start)/RATE)
    performance=stretch(cut,tempo,engine)
    after_loud,after_peak=(before_loud,before_peak) if tempo==1 else measure(performance)
    gain = min(TARGET_LUFS-after_loud,PREENCODE_CEILING-after_peak,9)
    target.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target,prefix='.'+cue_id+'-',suffix='.mp3', delete=False) as holder:
        temp=Path(holder.name)
    try:
        for _ in range(4):
            encode(master_pcm(performance,gain),temp,cue_id,'112k')
            output = decoded(temp)
            loud,peak = measure(output)
            if peak<=MAX_DBTP:break
            gain-=peak-MAX_DBTP+.13
        else:raise ValueError('True peak remained above the release ceiling for '+cue_id)
        # LAME/FFmpeg can round the final gapless discard by a few dozen samples.
        if abs(len(performance)-len(output)) > 4 * 64:
            raise ValueError('The decoded sample count changed unexpectedly: '+cue_id)
        ms = playable_duration(temp)
        cliphash=digest(temp.read_bytes())
        temp.chmod(0o644)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    return dict(id=cue_id,file=path.name,raw_sha256=h,master_sha256=cliphash,bytes=path.stat().st_size,
        raw_samples=len(source_pcm)//4,trim_start_samples=start,trim_end_samples=len(source_pcm)//4-end,
        trimmed_source_ms=round((end-start)*1000/RATE),source_words_per_minute=round(source_wpm,1),
        pace_target_wpm=target_wpm,pace_ceiling_wpm=pace_ceiling,tempo_ratio=tempo,tempo_floor_reached=tempo==SLOWEST_TEMPO,
        time_stretcher=engine if tempo<1 else 'bypass',stretched_input_lufs=round(after_loud,2),stretched_input_true_peak_dbtp=round(after_peak,2),
        encoder_length_delta_samples=(len(output)-len(performance))//4,decoded_samples=len(output)//4,playable_ms=ms,decoded_ms=round(len(output)*1000/(4*RATE)),
        input_lufs=round(before_loud,2),input_true_peak_dbtp=round(before_peak,2),applied_gain_db=round(gain,4),
        output_lufs=round(loud,2),output_true_peak_dbtp=round(peak,2),words=words,
        words_per_minute=round(words*60*RATE/(len(output)//4),1))

def render_preview(records, raw, path):
    clips = []
    for cue in PREVIEW_IDS:
        info=records[cue];source=decoded(raw/(cue+'.mp3'))
        a=info['trim_start_samples']*4;b=len(source)-info['trim_end_samples']*4
        clips.append(master_pcm(stretch(source[a:b],info['tempo_ratio'],info['time_stretcher']),info['applied_gain_db']))
    separators = (.49,.56,.67,.82)
    parts=[clips[0]]
    for pause,clip in zip(separators,clips[1:]):
        parts.extend((bytes(round(pause*RATE)*4),clip))
    assembled=b''.join(parts)
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,suffix='.mp3',delete=False) as handle:
        temp=Path(handle.name)
    try:
        encode(assembled,temp,'Ash - Australian commentary audition','128k')
        pcm=decoded(temp);loud,peak=measure(pcm)
        if peak>MAX_DBTP:
            adjusted=master_pcm(assembled,MAX_DBTP-peak-.13)
            encode(adjusted,temp,'Ash - Australian commentary audition','128k')
            pcm=decoded(temp);loud,peak=measure(pcm)
        if peak>MAX_DBTP:raise ValueError('Audition exceeds true-peak ceiling')
        ms=playable_duration(temp);temp.chmod(0o644);temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    return {'file':path.name,'cues':list(PREVIEW_IDS),'separator_seconds':list(separators),'playable_ms':ms,
            'lufs':loud,'true_peak_dbtp':peak,'sha256':digest(path.read_bytes())}

def write_sheet(path, bank, records):
    # Include pending IDs even on an interim pass so no script disappears from the sheet.
    stream=io.StringIO(newline='')
    fields=('id','status','text','file','source_words_per_minute','words_per_minute','pace_ceiling_wpm',
            'tempo_ratio','trimmed_source_ms','decoded_ms','playable_ms','output_lufs','output_true_peak_dbtp')
    writer=csv.DictWriter(stream,fieldnames=fields,extrasaction='ignore')
    writer.writeheader()
    for cue in bank:
        info=records.get(cue['id'],{})
        writer.writerow({**info,'id':cue['id'],'text':cue['text'],'status':'mastered' if info else 'awaiting source'})
    atomic(path,stream.getvalue().encode('utf-8'))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('raw',type=Path)
    parser.add_argument('--output',type=Path,default=DEFAULT_AUDIO)
    parser.add_argument('--report',type=Path,default=DEFAULT_REPORT)
    parser.add_argument('--preview',type=Path)
    parser.add_argument('--available',action='store_true',help='Master a partial incoming batch')
    parser.add_argument('--jobs',type=int,default=2)
    args=parser.parse_args()
    if args.jobs<1:parser.error('jobs must be a positive integer')
    bank_bytes=BANK.read_bytes()
    bank_hash=digest(bank_bytes)
    bank=json.loads(bank_bytes.decode().split('export const CUES = ',1)[1])
    wanted={c['id'] for c in bank}
    available={p.stem for p in args.raw.glob('*.mp3') if p.stem in wanted}
    missing=sorted(wanted-available)
    if (missing and not args.available) or not available:
        parser.exit(2,f'{len(available)}/{len(bank)} raw takes found. Missing: '+', '.join(missing)+'\n')
    old=json.loads(args.report.read_text()) if args.report.is_file() else {}
    prior={r['id']:r for r in old.get('clips',[])} if (old.get('master_version')==MASTER_VERSION and old.get('bank_sha256',bank_hash)==bank_hash) else {}
    ordered=[cue for cue in bank if cue['id'] in available]
    engine=choose_stretcher()
    def one(cue):return master(cue,args.raw,args.output,prior.get(cue['id']),engine)
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        rows=list(pool.map(one,ordered))
    rows_by_id={r['id']:r for r in rows}
    result={'master_version':MASTER_VERSION,'bank_sha256':bank_hash,'voice':'Danny – Thick Australian Accent','character':'Ash',
        'source':'ElevenLabs performance-directed takes','bank_size':len(bank),'mastered':len(rows),'missing':missing,
        'format':{'codec':'MP3','sample_rate_hz':RATE,'channels':1,'bitrate_kbps':112},
        'level_target_mono_lufs':TARGET_LUFS,'true_peak_ceiling_dbtp':MAX_DBTP,
        'processing':'Edge-only trim; slower native takes bypass stretching. Faster reads are slowed with pitch preserved, followed by constant gain and 2/4 ms outside ramps. No injected pauses and no cuts inside any line.',
        'stretch_engine':engine,'minimum_tempo':SLOWEST_TEMPO,'pitch_scale':1.0,
        'pace_policy':'8 or more words: leave up to 122 WPM, otherwise target 115–121. Up to 7 words: leave up to 132 WPM, otherwise target 125–131. Maximum slowing is 28%.',
        'duration_note':'playable_ms is the container duration ceiling used by the game. decoded_ms excludes encoder priming/padding.',
        'reading_rate_note':'WPM counts apostrophized words once and includes acting pauses. Source uses trimmed native speed; final uses decoded master duration.',
        'source_exceeded_155_wpm':[r['id'] for r in rows if r['source_words_per_minute']>155],
        'final_exceeded_pace_ceiling':[r['id'] for r in rows if r['words_per_minute']>r['pace_ceiling_wpm']],
        'at_tempo_floor':[r['id'] for r in rows if r['tempo_floor_reached']],
        'clips':rows}
    if args.preview and set(PREVIEW_IDS).issubset(rows_by_id):
        result['preview']=render_preview(rows_by_id,args.raw,args.preview)
    write_sheet(args.report.with_suffix('.csv'),bank,rows_by_id)
    atomic(args.report,(json.dumps(result,ensure_ascii=False,indent=2)+'\n').encode())
    print(f'Mastered {len(rows)}/{len(bank)} clips. Max {max(r["output_true_peak_dbtp"] for r in rows):.2f} dBTP. Report: {args.report}.',flush=True)

if __name__=='__main__':main()
