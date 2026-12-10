#!/usr/bin/env python3
"""Builds the Pancake website into _site/ for GitHub Pages.

1. Copies the site files.
2. Unpacks every game ZIP in game-zips/ into _site/games/<name>/, keeping its folders.
3. Finds each game's start page (usually index.html) and adds Pancake's game shim to it.
4. Writes _site/games/manifest.json, which Pancake reads to list the hosted games.

Run it locally with:  python3 tools/build_site.py
Only the Python standard library is used.
"""
import json, os, re, shutil, sys, zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '_site'
ZIPS = ROOT / 'game-zips'
SKIP_TOP = {'.git', '.github', 'tools', 'game-zips', '_site', 'node_modules'}
MAX_FILES, MAX_BYTES = 6000, 250 * 1024 * 1024
JUNK = re.compile(r'(^|/)(__MACOSX|\.DS_Store|Thumbs\.db|\.git)(/|$)')
IMG = {'.png', '.jpg', '.jpeg', '.webp', '.gif'}
CATS = None

def log(kind, msg):
    # GitHub shows ::warning / ::error lines as notes on the workflow run
    print(f'::{kind}::{msg}' if os.environ.get('GITHUB_ACTIONS') else f'{kind.upper()}: {msg}')

def slugify(s):
    s = re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
    return s[:48] or 'game'

def copy_site():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    for p in ROOT.iterdir():
        if p.name in SKIP_TOP or p.name.startswith('.'):
            continue
        if p.is_dir():
            shutil.copytree(p, OUT / p.name)
        else:
            shutil.copy2(p, OUT / p.name)
    (OUT / '.nojekyll').write_text('')

def safe_names(zf):
    names, total = [], 0
    for info in zf.infolist():
        n = info.filename.replace('\\', '/')
        if info.is_dir() or JUNK.search(n):
            continue
        p = PurePosixPath(n)
        if p.is_absolute() or '..' in p.parts or n.startswith('/') or ':' in p.parts[0]:
            raise ValueError(f'unsafe path inside the ZIP: {n}')
        total += info.file_size
        names.append((info, n))
    if not names:
        raise ValueError('the ZIP is empty')
    if len(names) > MAX_FILES:
        raise ValueError(f'too many files ({len(names)}, the limit is {MAX_FILES})')
    if total > MAX_BYTES:
        raise ValueError(f'too big unpacked ({total // 1048576} MB, the limit is {MAX_BYTES // 1048576} MB)')
    # If everything sits inside one top folder, treat that folder as the game's root.
    tops = {n.split('/')[0] for _, n in names}
    prefix = ''
    if len(tops) == 1 and all('/' in n for _, n in names):
        prefix = tops.pop() + '/'
    return [(i, n[len(prefix):]) for i, n in names], prefix

def find_entry(files, wanted=None):
    if wanted:
        w = wanted.strip('/')
        if w in files:
            return w
        raise ValueError(f'the start page "{wanted}" set in the metadata is not in the ZIP')
    if 'index.html' in files:
        return 'index.html'
    htmls = sorted((f for f in files if f.lower().endswith(('.html', '.htm'))), key=lambda f: (f.count('/'), not f.lower().endswith('index.html'), f))
    if not htmls:
        raise ValueError('no HTML start page found (add an index.html)')
    return htmls[0]

REF = re.compile(r'''(?:src|href)\s*=\s*["']([^"'#?]+)''', re.I)

def check_paths(game_dir, entry):
    warnings = []
    html = (game_dir / entry).read_text('utf-8', errors='replace')
    base = (game_dir / entry).parent
    for ref in REF.findall(html):
        if re.match(r'^[a-z][a-z0-9+.-]*:|^//|^data:|^mailto:', ref, re.I):
            continue
        if ref.startswith('/'):
            warnings.append(f'uses a root path "{ref}", which can break when Pancake lives in a sub-folder')
            continue
        target = (base / ref).resolve()
        if game_dir.resolve() not in target.parents and target != game_dir.resolve():
            warnings.append(f'points outside its own folder: "{ref}"')
        elif not target.exists():
            warnings.append(f'missing file "{ref}"')
    return warnings[:8]

def inject_shim(page, depth):
    html = page.read_text('utf-8', errors='replace')
    tag = f'<script src="{"../" * depth}_pancake/shim.js"></script>'
    if '_pancake/shim.js' in html:
        return
    m = re.search(r'<head[^>]*>', html, re.I)
    if m:
        html = html[:m.end()] + tag + html[m.end():]
    else:
        m = re.search(r'<html[^>]*>', html, re.I)
        html = (html[:m.end()] + tag + html[m.end():]) if m else tag + html
    page.write_text(html, 'utf-8')

def read_meta(zf, files, prefix, sidecar):
    meta = {}
    if sidecar.exists():
        meta.update(json.loads(sidecar.read_text('utf-8')))
    if 'pancake.json' in files:
        meta = {**json.loads(zf.read(prefix + 'pancake.json').decode('utf-8')), **meta}
    return meta

def text(v, n):
    return re.sub(r'\s+', ' ', str(v or '')).strip()[:n]

def build_game(zpath):
    slug = slugify(zpath.stem)
    game_dir = OUT / 'games' / slug
    with zipfile.ZipFile(zpath) as zf:
        items, prefix = safe_names(zf)
        files = {n for _, n in items}
        meta = read_meta(zf, files, prefix, zpath.with_suffix('.json'))
        entry = find_entry(files, meta.get('entry'))
        game_dir.mkdir(parents=True, exist_ok=True)
        for info, n in items:
            dest = game_dir / n
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(dest, 'wb') as dst:
                shutil.copyfileobj(src, dst)
    warnings = check_paths(game_dir, entry)
    inject_shim(game_dir / entry, len(PurePosixPath('games', slug, entry).parts) - 1)
    # Thumbnail: a picture next to the ZIP (same name), or one named in the metadata, or thumbnail.* inside.
    thumb = ''
    for ext in IMG:
        side = zpath.with_suffix(ext)
        if side.exists():
            shutil.copy2(side, game_dir / ('_thumb' + ext)); thumb = f'games/{slug}/_thumb{ext}'; break
    if not thumb:
        cands = [meta.get('thumbnail')] + [f for f in files if PurePosixPath(f).stem.lower() in ('thumbnail', 'thumb', 'cover') and PurePosixPath(f).suffix.lower() in IMG]
        for c in cands:
            if c and c in files:
                thumb = f'games/{slug}/{c}'; break
    if not thumb:
        warnings.append('no thumbnail (add a picture with the same name as the ZIP, like mygame.png)')
    for w in warnings:
        log('warning', f'{zpath.name}: {w}')
    src = text(meta.get('source'), 300)
    try:
        aspect = float(meta.get('aspect') or 1.6)
    except ValueError:
        aspect = 1.6
    return {
        'id': 'h-' + slug,
        'title': text(meta.get('title') or zpath.stem.replace('-', ' ').title(), 60),
        'category': text(meta.get('category') or 'Other', 24),
        'description': text(meta.get('description'), 200),
        'author': text(meta.get('author') or 'Unknown', 80),
        'license': text(meta.get('license'), 40),
        'source': src if src.startswith('https://') else '',
        'controls': text(meta.get('controls'), 120),
        'entry': f'games/{slug}/{entry}',
        'thumb': thumb,
        'aspect': max(0.4, min(3.0, aspect)),
        'isolation': 'shared' if meta.get('isolation') == 'shared' else 'strict',
        'warnings': warnings,
    }

def main():
    copy_site()
    (OUT / '_pancake').mkdir(exist_ok=True)
    shutil.copy2(ROOT / 'tools' / 'shim.js', OUT / '_pancake' / 'shim.js')
    games, failed = [], []
    for z in sorted(ZIPS.glob('*.zip')) if ZIPS.exists() else []:
        try:
            g = build_game(z)
            if any(x['id'] == g['id'] for x in games):
                raise ValueError('another ZIP already uses this name')
            games.append(g)
            print(f'OK  {z.name} -> {g["entry"]}')
        except Exception as e:  # one broken ZIP should not stop the site from publishing
            failed.append({'zip': z.name, 'error': str(e)})
            log('error', f'{z.name}: {e}')
            shutil.rmtree(OUT / 'games' / slugify(z.stem), ignore_errors=True)
    (OUT / 'games').mkdir(exist_ok=True)
    (OUT / 'games' / 'manifest.json').write_text(json.dumps({'version': 1, 'games': games, 'failed': failed}, indent=1), 'utf-8')
    print(f'Built {len(games)} hosted game(s), {len(failed)} failed.')

if __name__ == '__main__':
    sys.exit(main())
