#!/usr/bin/env python3
"""Recover or record the approved Ash bank with the official ElevenLabs REST API."""
import argparse
import base64
import contextlib
import fcntl
import getpass
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import quote, urlencode

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1]
SELECTED_PROMPTS = HERE / 'selected-prompts.json'
VOICE = 'dSX8MUEljgxrFygPwhF5'
DIRECTION = '[slowly] [dryly] '
HISTORY_PREFIXES = ('', DIRECTION, '[slowly] [under his breath] ', '[slowly] [reluctantly impressed] ')
FORMATS = {'.mp3', '.wav', '.ogg'}


class Problem(Exception):
    pass


class ApiError(Problem):
    def __init__(self, status, detail):
        self.status = status
        super().__init__(f'ElevenLabs returned HTTP {status}: {detail}')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def atomic(path, data, exclusive=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.take-', delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    try:
        if exclusive:
            os.link(tmp, path)
        else:
            os.replace(tmp, path)
        # Persist the directory entry before initiating any paid request.
        fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        tmp.unlink(missing_ok=True)


def dump(path, value):
    atomic(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def read_json(path):
    return json.loads(path.read_bytes())


def load_bank(game):
    editorial = read_json(HERE / 'Ash_Cue_Bank.json')
    source = (game / 'richmond/src/ash/bank.mjs').read_text()
    runtime = json.loads(source.split('export const CUES = ', 1)[1])
    if [{k: c[k] for k in ('id', 'text', 'file')} for c in editorial] != runtime:
        raise Problem('The runtime bank differs from the supplied editorial master. Reconcile the IDs, copy and stems first.')
    ids = [c['id'] for c in editorial]
    if len(set(ids)) != len(ids) or any(not re.fullmatch(r'[A-Z]{3}-\d{3}', x) for x in ids):
        raise Problem('Invalid or duplicated cue ID.')
    return editorial


def load_selected_prompts(bank):
    if not SELECTED_PROMPTS.exists():
        return {}
    selected = read_json(SELECTED_PROMPTS)
    ids = {c['id'] for c in bank}
    if not isinstance(selected, dict) or set(selected) - ids:
        raise Problem('selected-prompts.json must map approved cue IDs to their exact connector prompts.')
    owners = {prefix + c['text']: c['id'] for c in bank for prefix in HISTORY_PREFIXES}
    for cid, text in selected.items():
        if not isinstance(text, str) or not text.strip():
            raise Problem(f'{cid}: a selected connector prompt must be a nonempty string.')
        if owners.setdefault(text, cid) != cid:
            raise Problem(f'{cid}: this exact prompt belongs to another cue.')
    return selected


def selection(bank, args):
    if args.ids:
        ids = list(dict.fromkeys(x.strip().upper() for x in args.ids.split(',')))
        by_id = {c['id']: c for c in bank}
        unknown = set(ids) - by_id.keys()
        if unknown:
            raise Problem('Unknown cues: ' + ', '.join(sorted(unknown)))
        return [by_id[i] for i in ids]
    if args.audition:
        return sorted((c for c in bank if c['audition_order']), key=lambda c: c['audition_order'])
    return bank


class Service:
    def __init__(self):
        self.key = os.environ.get('ELEVENLABS_API_KEY') or os.environ.get('XI_API_KEY')
        if not self.key and sys.stdin.isatty():
            self.key = getpass.getpass('ElevenLabs API key (hidden): ').strip()
        if not self.key:
            raise Problem('Set ELEVENLABS_API_KEY locally for this network command.')

    def __call__(self, method, path, body=None):
        conn = http.client.HTTPSConnection('api.elevenlabs.io', timeout=120)
        try:
            conn.request(method, path, None if body is None else json.dumps(body).encode(),
                         {'xi-api-key': self.key, 'content-type': 'application/json'})
            res = conn.getresponse()
            data = res.read()
            if not 200 <= res.status < 300:
                try:
                    detail = json.loads(data)['detail']
                    detail = detail.get('status', str(res.reason)) if isinstance(detail, dict) else str(res.reason)
                except (ValueError, KeyError, TypeError):
                    detail = str(res.reason)
                raise ApiError(res.status, detail)
            return data, res.getheader('request-id') or res.getheader('x-request-id')
        finally:
            conn.close()


def choose_model(service, requested):
    models = json.loads(service('GET', '/v1/models')[0])
    available = {m['model_id'] for m in models if m.get('can_do_text_to_speech') is True}
    choices = ['eleven_v4', 'eleven_v3', 'eleven_multilingual_v2'] if requested == 'auto' else [requested]
    for m in choices:
        if m in available:
            return m
    raise Problem('No requested speech model was returned by this account: ' + ', '.join(choices))


def history_for(service, voice, wanted, model='auto', expected=None, selected=None):
    texts = {prefix + cue['text']: cue['id'] for cue in wanted for prefix in HISTORY_PREFIXES}
    preferred = {c['id']: selected[c['id']] for c in wanted if selected and c['id'] in selected}
    texts.update({text: cid for cid, text in preferred.items()})
    matches, cursors = {}, set()
    query = {'voice_id': voice, 'source': 'TTS', 'page_size': 100, 'sort_direction': 'desc'}
    if model != 'auto':
        query['model_id'] = model
    while True:
        page = json.loads(service('GET', '/v1/history?' + urlencode(query))[0])
        for h in page['history']:
            cid = texts.get(h.get('text'))
            if not cid or h.get('voice_id') != voice or h.get('source') != 'TTS' or not h.get('history_item_id'):
                continue
            if model != 'auto' and h.get('model_id') != model:
                continue
            previous = (expected or {}).get(cid, {})
            if previous.get('request_id') and previous['request_id'] != h.get('request_id'):
                continue
            if previous.get('history_item_id') and previous['history_item_id'] != h['history_item_id']:
                continue
            # Descending history. The elected performance can precede a newer ordinary take.
            chosen = preferred.get(cid)
            if cid not in matches or h['text'] == chosen and matches[cid]['text'] != chosen:
                matches[cid] = h
        have_all = len(matches) == len(wanted) and all(
            matches[cid]['text'] == text or (expected or {}).get(cid, {}).get('history_item_id') or
            (expected or {}).get(cid, {}).get('request_id') for cid, text in preferred.items())
        if not page.get('has_more') or have_all:
            return matches
        cursor = page.get('last_history_item_id')
        if not cursor or cursor in cursors:
            raise Problem('History pagination stopped advancing. No new generation was attempted.')
        cursors.add(cursor)
        query['start_after_history_item_id'] = cursor


def audio_type(data):
    if data[:4] in (b'RIFF', b'RF64') and data[8:12] == b'WAVE':
        return '.wav'
    if data.startswith(b'OggS'):
        return '.ogg'
    if data.startswith(b'ID3') or len(data)>2 and data[0]==255 and data[1]&224==224:
        return '.mp3'
    raise Problem('The response is not a supported WAV, MP3 or Ogg audio file.')


class Batch:
    def __init__(self, game, work):
        self.game, self.work = Path(game), Path(work)
        self.audio = self.game / 'richmond/assets/ash'
        self.duration = runpy.run_path(str(self.game / 'tools/index-ash-takes.py'))['duration_ms']

    def note(self, folder, cue):
        return self.work / folder / (cue['id'] + '.json')

    def sources(self, cue):
        stem = Path(cue['file']).stem
        return [p for d in (self.work / 'takes', self.audio) for ext in sorted(FORMATS)
                if (p := d / (stem + ext)).is_file()]

    def existing(self, cue, allow_restore=False):
        paths = self.sources(cue)
        if not paths:
            if self.note('receipts', cue).exists() and not allow_restore:
                raise Problem(f"{cue['id']}: the receipt exists but the take is missing. Restore it or use import/recover.")
            return None
        checks = {(p.suffix, digest(p.read_bytes())) for p in paths}
        if len(checks) != 1:
            raise Problem(f"{cue['id']}: conflicting local takes. Choose one file and keep the other outside the runtime/archive.")
        path = paths[0]
        if audio_type(path.read_bytes()) != path.suffix:
            raise Problem(f'{path.name}: file contents and extension disagree.')
        ms = self.duration(path)
        if not ms or ms <= 0:
            raise Problem(f'{path.name}: missing, invalid or unexpected audio length. Install ffprobe for MP3/Ogg.')
        receipt = self.note('receipts', cue)
        if receipt.exists():
            rec = read_json(receipt)
            if rec['sha256'] != next(iter(checks))[1] or rec['text'] != cue['text'] or ms != rec['duration_ms']:
                raise Problem(f"{cue['id']}: receipt, duration or script no longer matches the audio.")
        return path, ms

    def save(self, cue, raw, info):
        ext = audio_type(raw)
        target = self.work / 'takes' / (Path(cue['file']).stem + ext)
        old = self.note('receipts', cue)
        if old.exists() and read_json(old)['sha256'] != digest(raw):
            raise Problem(f"{cue['id']}: recovered file differs from its recorded fingerprint. Keep the existing take and restore its original bytes.")
        present = self.sources(cue)
        if any(p.suffix != ext or digest(p.read_bytes()) != digest(raw) for p in present):
            raise Problem(f"{cue['id']}: a different take already exists.")
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent,suffix=ext,prefix='.validate-') as tmp:
            tmp.write(raw)
            tmp.flush()
            ms = self.duration(Path(tmp.name))
        if not ms or ms <= 0:
            raise Problem(f"{cue['id']}: invalid audio duration. Install ffprobe for MP3/Ogg.")
        receipt = dict(info, id=cue['id'], text=cue['text'], file=target.name,
                       sha256=digest(raw), duration_ms=ms)
        if not target.exists():
            atomic(target, raw, exclusive=True)
        dump(self.note('receipts', cue), receipt)
        self.note('pending', cue).unlink(missing_ok=True)
        print(f"{cue['id']}  {info['source']}  {ms} ms  {target.name}", flush=True)

    def finish_response(self, cue):
        response = self.note('responses', cue)
        if not response.exists():
            return False
        stub = read_json(self.note('pending', cue))
        data = read_json(response)
        if stub['text'] != cue['text']:
            raise Problem(f"{cue['id']}: cached request script mismatch.")
        raw = base64.b64decode(data['audio_base64'], validate=True)
        if audio_type(raw) != '.mp3':
            raise Problem(f"{cue['id']}: the timestamp endpoint returned another encoding. Use history recovery.")
        self.save(cue, raw, {**stub, 'source': 'ElevenLabs TTS', 'alignment': data.get('alignment'),
                             'normalized_alignment': data.get('normalized_alignment')})
        response.unlink()
        return True

    def record(self, cue, service, voice, model, retry, selected_prompt=None):
        pending = self.note('pending', cue)
        if pending.exists() and retry != cue['id']:
            raise Problem(f"{cue['id']}: a prior request has an unknown outcome. Run recover or import its audio. "
                          f"Use --retry-uncertain {cue['id']} only after checking the remote history.")
        # The converter and existing game indexer both measure the actual MP3 container.
        if not shutil.which('ffprobe'):
            raise Problem('Install ffprobe before submitting speech, so the returned recording can be indexed.')
        text = cue['text']
        if model in {'eleven_v3','eleven_v4'}:
            text = selected_prompt or (DIRECTION + text)
        info = {'voice_id': voice, 'model_id': model, 'text': cue['text'], 'submitted_text': text}
        dump(pending, info)
        path = '/v1/text-to-speech/' + quote(voice, safe='') + '/with-timestamps?output_format=mp3_44100_128'
        try:
            raw, rid = service('POST', path, {'text': text,'model_id': model})
        except ApiError as e:
            if e.status in (400,401,403,404,422,429):
                pending.unlink(missing_ok=True)
            raise
        # First write the provider response without parsing. Restart can finish the
        # original paid request even after a malformed response or post-save crash.
        atomic(self.note('responses', cue), raw)
        if rid:
            dump(pending, {**info, 'request_id': rid})
        self.finish_response(cue)

    def restore_history(self, cue, h, service):
        hid = h['history_item_id']
        data, _ = service('GET', '/v1/history/' + quote(hid,safe='') + '/audio')
        self.save(cue, data, {'source':'ElevenLabs history','history_item_id':hid,'voice_id':h['voice_id'],
                            'model_id':h.get('model_id'),'submitted_text':h['text'],'request_id':h.get('request_id'),
                            'alignment':h.get('alignments')})
        self.note('responses', cue).unlink(missing_ok=True)

    def install(self, cue):
        result = self.existing(cue)
        if result:
            path, _ = result
            dest = self.audio / path.name
            if not dest.exists():
                atomic(dest, path.read_bytes(), exclusive=True)


def local_import(batch, cues, folder, mapping):
    imported = 0
    for c in cues:
        cid = c['id']
        if mapping:
            paths = [folder / mapping[cid]] if cid in mapping else []
        else:
            stems = [Path(c['file']).stem, cid]
            paths = [folder / (s+ext) for s in stems for ext in sorted(FORMATS) if (folder / (s+ext)).is_file()]
        if len(paths) > 1:
            raise Problem(f'{cid}: multiple source takes. Use --map to choose a specific export.')
        if paths:
            src = paths[0]
            data = src.read_bytes()
            if not batch.sources(c) or not batch.note('receipts',c).exists():
                batch.save(c, data, {'source':'local import','original_name':src.name})
            elif digest(batch.existing(c)[0].read_bytes()) != digest(data):
                raise Problem(f'{cid}: the imported audio differs from the existing take.')
            imported += 1
    print(f'{imported} input takes matched the selected cues.')


@contextlib.contextmanager
def locked(directory):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / '.batch.lock').open('a+b') as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Problem(f'An export is already running in {directory}.')
        yield


def run(args, service=None):
    bank = load_bank(args.game)
    selected = load_selected_prompts(bank)
    cues = selection(bank,args)
    batch = Batch(args.game,args.work)
    if args.retry_uncertain and (args.action != 'record' or not args.ids or len(cues) != 1 or cues[0]['id'] != args.retry_uncertain):
        raise Problem('--retry-uncertain requires record --ids CUE --retry-uncertain CUE for one cue.')
    if args.report and args.action != 'plan':
        raise Problem('--report is available on the offline plan command.')
    with locked(batch.work):
        if args.action == 'import':
            if args.files is None:
                raise Problem('Supply --files DIRECTORY for local import.')
            mapping = read_json(args.map) if args.map else None
            if mapping is not None and (not isinstance(mapping,dict) or set(mapping)-{c['id'] for c in bank}):
                raise Problem('The import map must be an object keyed by approved cue IDs.')
            local_import(batch,cues,args.files,mapping)
            return
        if args.action == 'install':
            with locked(batch.audio):
                for c in cues:
                    batch.install(c)
                subprocess.run([sys.executable,str(args.game / 'tools/index-ash-takes.py')], check=True)
            return
        missing, inventory = [], []
        for c in cues:
            # After a process dies between writing a receipt and deleting its raw response,
            # a completed, validated receipt always wins.
            if batch.note('responses',c).exists() and batch.note('pending',c).exists():
                if args.action != 'plan':
                    try:
                        batch.finish_response(c)
                    except (ValueError, KeyError, Problem):
                        if args.action != 'recover':
                            raise Problem(f"{c['id']}: downloaded response could not be finalized. Run recover to retrieve the original take.")
                else:
                    print(c['id'], 'downloaded response awaiting local finalization')
                    inventory.append({'id':c['id'], 'state':'response-saved'})
                    continue
            take = batch.existing(c,allow_restore=args.action=='recover')
            if take is None:
                missing.append(c)
                state = 'uncertain' if batch.note('pending',c).exists() else 'missing'
                inventory.append({'id':c['id'], 'state':state})
            else:
                inventory.append({'id':c['id'], 'state':'available', 'file':take[0].name, 'duration_ms':take[1]})
        chars = sum(len(c['text']) for c in missing)
        print(f'{len(cues)} selected; {len(missing)} missing; {chars} spoken characters missing.', flush=True)
        if args.report:
            dump(args.report, {'selected': len(cues), 'missing_spoken_characters': chars, 'cues': inventory})
        if args.action == 'plan' or not missing:
            return
        api = service
        if not args.skip_history or args.action == 'recover':
            api = api or Service()
            previous = {c['id']: read_json(batch.note('receipts',c)) for c in missing if batch.note('receipts',c).exists()}
            matches = history_for(api,args.voice,missing,args.model,previous,selected)
            for c in missing:
                if c['id'] in matches:
                    batch.restore_history(c,matches[c['id']],api)
            missing = [c for c in missing if c['id'] not in matches]
            print(f'{len(missing)} selected cues still missing after history recovery.', flush=True)
        if args.action == 'recover' or not missing:
            return
        if args.limit:
            missing = missing[:args.limit]
        if args.retry_uncertain and (len(missing)!=1 or missing[0]['id']!=args.retry_uncertain):
            raise Problem('--retry-uncertain requires selecting only that missing cue using --ids.')
        api = api or Service()
        model = choose_model(api,args.model)
        print(f'Voice {args.voice}; model {model}; up to {len(missing)} new speech requests.',flush=True)
        for c in missing:
            batch.record(c,api,args.voice,model,args.retry_uncertain,selected.get(c['id']))


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['plan','recover','import','record','install'])
    p.add_argument('--game',type=Path,default=GAME)
    p.add_argument('--work',type=Path,default=GAME.parent/'Ash_Recording_Work')
    g = p.add_mutually_exclusive_group()
    g.add_argument('--audition',action='store_true',help='Use the twelve approved audition cues.')
    g.add_argument('--ids',help='Comma-separated cue IDs. The default selects the entire master.')
    p.add_argument('--voice',default=VOICE,help="Danny's voice ID is the default.")
    p.add_argument('--model',default='auto',help='Default detects speech models available to the account.')
    p.add_argument('--limit',type=int,help='Maximum new speech requests this run. Existing audio is recovered first.')
    p.add_argument('--retry-uncertain',metavar='CUE',help='Authorize resubmission of one interrupted request.')
    p.add_argument('--skip-history',action='store_true',help='During record, bypass the normal history recovery.')
    p.add_argument('--report',type=Path,help='Write a per-cue JSON inventory with plan.')
    p.add_argument('--files',type=Path,help='Directory of existing recordings for import.')
    p.add_argument('--map',type=Path,help='Optional JSON map from cue ID to exact import filename.')
    return p


if __name__ == '__main__':
    try:
        args = parser().parse_args()
        if args.limit is not None and args.limit < 1:
            raise Problem('--limit must be a positive number.')
        run(args)
    except (Problem,OSError,ValueError,KeyError,subprocess.SubprocessError) as exc:
        sys.exit(str(exc))
