#!/usr/bin/env python3
"""Index locally installed Ash clips for served and bundled editions."""
import json
import math
import shutil
import subprocess
import wave
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULES = ROOT / 'richmond/src/ash'
AUDIO = ROOT / 'richmond/assets/ash'


def duration_ms(path):
    if path.suffix == '.wav':
        try:
            with wave.open(str(path), 'rb') as stream:
                if stream.getframerate() and stream.getnframes():
                    return math.ceil(1000 * stream.getnframes() / stream.getframerate())
        except (wave.Error, EOFError):
            pass
    if shutil.which('ffprobe'):
        result = subprocess.run(['ffprobe','-v','error','-show_entries','format=duration',
                                 '-of','default=noprint_wrappers=1:nokey=1',str(path)],capture_output=True,text=True)
        try:
            value = float(result.stdout.strip())
            if result.returncode == 0 and math.isfinite(value) and value > 0:
                return math.ceil(value * 1000)
        except ValueError:
            pass
    return None


def main():
    cues = json.loads((MODULES / 'bank.mjs').read_text().split('export const CUES = ', 1)[1])
    names = {Path(cue['file']).stem:cue['id'] for cue in cues}
    recordings = {}
    durations = {}
    AUDIO.mkdir(parents=True, exist_ok=True)
    for clip in sorted(AUDIO.iterdir()):
        if not clip.is_file() or clip.name.startswith('.'):
            continue
        if clip.suffix not in ('.wav','.mp3','.ogg') or clip.stem not in names:
            raise SystemExit(f'Unrecognised take {clip.name}. Use the filename from the cue bank and wav, mp3 or ogg.')
        cue = names[clip.stem]
        if cue in recordings:
            raise SystemExit(f'More than one format for {cue}. Keep one take per ID.')
        with clip.open('rb') as stream:
            header = stream.read(12)
        valid = (clip.suffix == '.wav' and header[:4] in (b'RIFF', b'RF64') and header[8:12] == b'WAVE'
                 or clip.suffix == '.ogg' and header.startswith(b'OggS')
                 or clip.suffix == '.mp3' and (header.startswith(b'ID3') or len(header)>=2 and header[0]==255 and header[1]&224 == 224))
        if not valid or clip.stat().st_size <= 44:
            raise SystemExit(f'{clip.name} has no recognisable audio header or is empty.')
        recordings[cue] = f'assets/ash/{clip.name}'
        duration = duration_ms(clip)
        if duration is not None:
            durations[cue] = duration
    content = '// Installed clips, with paths relative to richmond/index.html.\nexport const RECORDINGS = '+json.dumps(recordings,indent=2)+'\n'
    content += 'export const CLIP_MS = ' + json.dumps(durations,indent=2) + '\n'
    path = MODULES / 'recordings.mjs'
    if not path.exists() or path.read_text()!=content:
        with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=MODULES,delete=False) as tmp:
            tmp.write(content)
        Path(tmp.name).replace(path)
    print(f'Indexed {len(recordings)} of {len(names)} Ash cues.')


if __name__=='__main__':
    main()
