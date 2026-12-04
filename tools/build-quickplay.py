#!/usr/bin/env python3
"""Generate the local double-click edition. Requires only Python 3.8+ standard library."""
import argparse, base64, gzip, json, re, posixpath, mimetypes, struct, hashlib
from pathlib import Path
parser = argparse.ArgumentParser(description='Bundle the Richmond game and its assets into one offline Quickplay HTML file.')
parser.add_argument('output', type=Path, help='Destination HTML path')
output = parser.parse_args().output.expanduser().resolve()
root = Path(__file__).resolve().parents[1]
modules = {}
pattern = re.compile('((?:\\bfrom\\s*|\\bimport\\s*)["\'])(\\.[^"\']+)(["\'])')

def collect(key):
    """Collect the entry and its relative ES module dependencies."""
    if key in modules:
        return
    source = (root / key).read_text(encoding='utf-8')
    mods = []

    def convert(m):
        path = posixpath.normpath(posixpath.join(posixpath.dirname(key), m[2]))
        mods.append(path)
        return m[1] + '@APP:' + path + m[3]
    source = pattern.sub(convert, source)
    source = source.replace('import.meta.url', json.dumps('https://app.invalid/' + key)).replace('new URL(', 'new globalThis.QuickURL(')
    if key == 'richmond/src/cup.mjs':
        source = source.replace("{type: 'module'}", "{type: 'classic'}")
    modules[key] = source
    for dep in mods:
        collect(dep)
collect('richmond/src/play.mjs')
collect('rivals/match-worker.mjs')
assets = {}
raw = bytearray()
chunks = {}

def segments(data, glb):
    """Preserve exact bytes while deduplicating shared GLB mesh and texture buffers."""
    cuts = {0, len(data)}
    if glb:
        jsonlength = struct.unpack_from('<I', data, 12)[0]
        info = json.loads(data[20:20 + jsonlength])
        start = 28 + jsonlength
        for view in info.get('bufferViews', []):
            first = start + view.get('byteOffset', 0)
            cuts.add(first)
            cuts.add(first + view['byteLength'])
    result = []
    for a, b in zip(sorted(cuts), sorted(cuts)[1:]):
        if a == b:
            continue
        block = data[a:b]
        key = hashlib.sha256(block).digest()
        if key not in chunks:
            chunks[key] = [len(raw), len(block)]
            raw.extend(block)
        result.append(chunks[key])
    return result
# The worker and course share the same match and replay modules. Only the three
# on-course meshes belong in Quickplay. The higher-resolution studio assets
# stay in the editable package.
asset_patterns = [
    'richmond/assets/*',
    'estate/assets/*.glb',
    'estate/music/*.mp3',
    'characters/boofie-estate/*.glb',
    'richmond/assets/ash/*.wav',
    'richmond/assets/ash/*.mp3',
    'richmond/assets/ash/*.ogg',
    'rivals/portraits/*',
    'rivals/lod/*.glb',
    'rivals/lod/catalogue.json',
    # Rivals use their own grip coordinate frame for the original seed equipment.
    'equipment/driver_seed.glb',
    'equipment/iron_seed.glb',
    'equipment/wedge_seed.glb',
    'equipment/putter_seed.glb',
    'progression/art/*',
    'characters/boofio/skeleton.json',
    'animation/clubs/*.json',
    'animation/clubs/*.glb',
]
for gl in asset_patterns:
    for p in sorted(root.glob(gl)):
        if not p.is_file():
            continue
        data = p.read_bytes()
        assets[p.relative_to(root).as_posix()] = [segments(data, p.suffix == '.glb'), mimetypes.guess_type(p)[0] or 'application/octet-stream']
html = (root / 'richmond/index.html').read_text(encoding='utf-8')

def style(m):
    key = posixpath.normpath(posixpath.join('richmond', m[1]))
    css = (root / key).read_text(encoding='utf-8')
    css = re.sub('url\\([\'\\"]?(\\.\\.[^)\'\\"]+)[\'\\"]?\\)', lambda x: 'url(QUICK_ASSET_' + posixpath.normpath(posixpath.join(posixpath.dirname(key), x[1])) + ')', css)
    return '<style type="text/plain">' + css + '</style>'
html = re.sub('<link rel="stylesheet" href="([^"]+)">', style, html)
html = re.sub('<img([^>]+?)src="([^"]+)"', lambda m: '<img' + m[1] + 'data-asset="' + posixpath.normpath(posixpath.join('richmond', m[2])) + '"', html)
html = html.replace('<a href="../viewer/">Swing studio</a> · <a href="../controller/">Controller setup</a>', 'Swing studio and controller diagnostics are included in the developer ZIP.')
run = Path(__file__).with_name('quickplay-loader.js').read_text(encoding='utf-8')
run = run.replace('ASSETS', json.dumps(assets, separators=(',', ':'))).replace('MODULES', json.dumps(modules, separators=(',', ':')))
body = '<div id="quick-status" style="position:fixed;inset:0;z-index:9999;display:grid;place-content:center;font:20px system-ui;color:#fff;background:#15372c">Opening Richmond Park…</div><script id="quick-bytes" type="application/octet-stream">' + base64.b64encode(gzip.compress(raw, compresslevel=3, mtime=0)).decode() + '</script><script>' + run.replace('</script', '<\\/script') + '</script>'
out = output
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html.replace('<script type="module" src="src/play.mjs"></script>', body), encoding='utf-8')
print(out, out.stat().st_size, len(modules), len(assets))
