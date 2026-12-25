#!/usr/bin/env python3
"""Speed pass for the static site. Run it after publishing or regenerating pages.

    python3 -m venv ~/.cache/frostfire-site/venv
    ~/.cache/frostfire-site/venv/bin/pip install fonttools brotli pillow
    ~/.cache/frostfire-site/venv/bin/python scripts/speed-pass.py          # rewrite pages
    ~/.cache/frostfire-site/venv/bin/python scripts/speed-pass.py --check  # report only, exit 1 if work is pending

What it does (safe to run again and again; text, links and schema are never touched):

1. Icons. Pages used to load all of Font Awesome from cdnjs (19 KB of CSS + 270 KB of fonts,
   arriving late, so icons popped in and moved the layout). This keeps only the icons the
   site uses: a small CSS block inside each page and three small font files in /fonts/
   (named by content hash, cached for a year). A page that uses a new icon gets it the next
   time this runs.
2. Photo at the top of a page (the wide picture under the title). Unsplash and CRM-storage
   pictures are copied to /images/hero/ in AVIF + WebP + JPEG at 480/720/960/1200 px, the
   <img> gets width/height, loads first (eager, high priority) and is preloaded in <head>.
3. Local JPEG/PNG pictures in <img> tags get AVIF + WebP copies in /images/opt/ and a
   <picture> wrapper. The original stays as the fallback.
4. Names for controls that only show an icon (the phone-menu open/close buttons) and a title on
   map frames, so screen readers and Lighthouse's accessibility check can tell what they are.

Not done here, because it lives in shared files every page loads (nothing to re-run):
third-party tags wait for the visitor's first action (js/attribution.js), and the chat widget,
reviews and phone-number scripts (chat-widget.js, js/*.js).
"""
from __future__ import annotations

import hashlib
import html as htmllib
import io
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / '.cache' / 'frostfire-site'
FA_VERSION = '6.5.1'
FA_BASE = f'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/{FA_VERSION}'
FA_FONTS = {  # css font-family -> (source file, output stem)
    'Font Awesome 6 Free:900': ('fa-solid-900.woff2', 'fa-solid'),
    'Font Awesome 6 Free:400': ('fa-regular-400.woff2', 'fa-regular'),
    'Font Awesome 6 Brands:400': ('fa-brands-400.woff2', 'fa-brands'),
}
SKIP_DIRS = {'.git', '.wrangler', 'node_modules', '__pycache__'}
HERO_WIDTHS = (480, 720, 960, 1200)
AVIF_Q, WEBP_Q, JPEG_Q = 62, 80, 82
UA = {'User-Agent': 'Mozilla/5.0 (site build script)'}

CHECK = '--check' in sys.argv
changed_files: list[str] = []
notes: list[str] = []


def site_files(*suffixes: str):
    for p in sorted(ROOT.rglob('*')):
        if p.is_file() and p.suffix in suffixes and not (set(p.relative_to(ROOT).parts) & SKIP_DIRS):
            yield p


def fetch(url: str, dest: Path) -> bytes:
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            dest.write_bytes(r.read())
    return dest.read_bytes()


def write_if_changed(path: Path, data: bytes | str) -> bool:
    raw = data.encode('utf-8') if isinstance(data, str) else data
    if path.exists() and path.read_bytes() == raw:
        return False
    if not CHECK:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    changed_files.append(str(path.relative_to(ROOT)))
    return True


# ───────────────────────────── 1. icons ─────────────────────────────

FA_LINK_RE = re.compile(
    r'[ \t]*<link[^>]+font-awesome/[\d.]+/css/all\.min\.css[^>]*>(?:\s*<noscript>\s*<link[^>]+font-awesome[^>]*>\s*</noscript>)?',
    re.I)
ICON_BLOCK_RE = re.compile(r'[ \t]*<!--ff-icons-->.*?<!--/ff-icons-->', re.S)
ICON_CLASS_RE = re.compile(r'(?<![\w-])fa(?:-[a-z0-9]+)+(?![\w-])|(?<![\w-])fa[srbld]?(?![\w-])')


def split_blocks(css: str):
    """Top-level (prelude, body) pairs of a minified stylesheet."""
    out, i, n = [], 0, len(css)
    while i < n:
        j = css.find('{', i)
        if j < 0:
            break
        depth, k = 1, j + 1
        while depth and k < n:
            if css[k] == '{':
                depth += 1
            elif css[k] == '}':
                depth -= 1
            k += 1
        out.append((css[i:j].strip(), css[j + 1:k - 1]))
        i = k
    return out


def prune_css(css: str, used: set[str], fonts_out: dict[str, str]):
    """Keep base rules, used icons/utilities and the three font faces. Returns (css, codepoints)."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    kept, codepoints = [], set()

    def keep_rule(prelude: str, body: str):
        sels = []
        for sel in prelude.split(','):
            classes = re.findall(r'\.(fa[\w-]*)', sel)
            if all(c in used for c in classes):
                sels.append(sel.strip())
        if not sels:
            return None
        for m in re.finditer(r'content:"\\([0-9a-f]+) ?"', body):
            codepoints.add(int(m.group(1), 16))
        return ','.join(sels) + '{' + body + '}'

    for prelude, body in split_blocks(css):
        if prelude.startswith('@font-face'):
            fam = re.search(r'font-family:"([^"]+)"', body)
            weight = re.search(r'font-weight:(\d+)', body)
            key = f'{fam.group(1)}:{weight.group(1)}' if fam and weight else ''
            if key in fonts_out:
                kept.append('@font-face{font-family:"%s";font-style:normal;font-weight:%s;font-display:block;'
                            'src:url(%s) format("woff2")}' % (fam.group(1), weight.group(1), fonts_out[key]))
        elif prelude.startswith('@keyframes') or prelude.startswith('@-webkit-keyframes'):
            kept.append(('KEYFRAMES', prelude, body))
        elif prelude.startswith('@media'):
            inner = [r for r in (keep_rule(p, b) for p, b in split_blocks(body)) if r]
            if inner:
                kept.append(prelude + '{' + ''.join(inner) + '}')
        else:
            rule = keep_rule(prelude, body)
            if rule:
                kept.append(rule)
    text = ''.join(k for k in kept if isinstance(k, str))
    frames = ''
    for k in kept:
        if isinstance(k, tuple):
            name = k[1].split()[-1]
            if k[1].startswith('@keyframes') and re.search(r'animation-name:%s\b' % re.escape(name), text):
                frames += k[1] + '{' + k[2] + '}'
    return text + frames, codepoints


def build_icons(pages: dict[Path, str]):
    from fontTools import subset
    from fontTools.ttLib import TTFont

    used: set[str] = set()
    for p in site_files('.html', '.js', '.mjs', '.py', '.json'):
        if p.name == 'speed-pass.py':
            continue
        # Our own block is skipped: its font file names look like icon names.
        used.update(ICON_CLASS_RE.findall(ICON_BLOCK_RE.sub('', p.read_text('utf-8', errors='ignore'))))
    css_src = fetch(f'{FA_BASE}/css/all.min.css', CACHE / f'fa-{FA_VERSION}' / 'all.min.css').decode('utf-8')

    known = set(re.findall(r'\.(fa[\w-]*)', css_src))
    missing = sorted(c for c in used if c.startswith('fa-') and c not in known)
    if missing:
        notes.append('icon names not in Font Awesome %s (they show nothing today either): %s' % (FA_VERSION, ', '.join(missing)))

    # First pass to learn the codepoints, then subset and name the fonts by content.
    _, codepoints = prune_css(css_src, used, {k: '' for k in FA_FONTS})
    fonts_out: dict[str, str] = {}
    style_used = {'Font Awesome 6 Free:900': True,
                  'Font Awesome 6 Free:400': bool(used & {'far', 'fa-regular'}),
                  'Font Awesome 6 Brands:400': bool(used & {'fab', 'fa-brands'})}
    live_names = set()
    for key, (src_name, stem) in FA_FONTS.items():
        if not style_used[key]:
            continue
        src = CACHE / f'fa-{FA_VERSION}' / src_name
        fetch(f'{FA_BASE}/webfonts/{src_name}', src)
        font = TTFont(str(src))
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        opts.notdef_outline = True
        opts.name_IDs = [1, 2]
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=sorted(codepoints))
        sub.subset(font)
        buf = io.BytesIO()
        font.save(buf)
        data = buf.getvalue()
        # Name by the glyph set, so a re-run with the same icons keeps the same file.
        digest = hashlib.sha256((FA_VERSION + src_name + ','.join(map(str, sorted(codepoints)))).encode()).hexdigest()[:8]
        name = f'{stem}.{digest}.woff2'
        if not (ROOT / 'fonts' / name).exists():
            write_if_changed(ROOT / 'fonts' / name, data)
        live_names.add(name)
        fonts_out[key] = f'/fonts/{name}'
    for old in (ROOT / 'fonts').glob('fa-*.woff2'):
        if old.name not in live_names:
            if not CHECK:
                old.unlink()
            changed_files.append(f'fonts/{old.name} (removed)')

    css, _ = prune_css(css_src, used, fonts_out)
    solid = fonts_out['Font Awesome 6 Free:900']
    block = ('<!--ff-icons--><link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>'
             '<style>%s</style><!--/ff-icons-->' % (solid, css))
    for path, text in pages.items():
        new = ICON_BLOCK_RE.sub(lambda m: block, text) if ICON_BLOCK_RE.search(text) else FA_LINK_RE.sub(lambda m: block, text, count=1)
        new = FA_LINK_RE.sub('', new)  # a second copy of the old link, if any
        pages[path] = new
    return len(css), {k: v for k, v in fonts_out.items()}


# ───────────────────────────── 2. top-of-page photo ─────────────────────────────

IMG_RE = re.compile(r'<img\b[^>]*>', re.I)
ATTR_RE = re.compile(r'([\w:-]+)\s*=\s*"([^"]*)"')
HERO_PRELOAD_RE = re.compile(r'[ \t]*<link rel="preload" as="image"[^>]*data-ff-hero[^>]*>\n?')
REMOTE_HERO_RE = re.compile(r'^https://(images\.unsplash\.com/photo-|[a-z0-9]+\.supabase\.co/storage/v1/object/public/website-photos/)')


def attr(tag: str, name: str):
    m = re.search(r'\b%s\s*=\s*"([^"]*)"' % re.escape(name), tag, re.I)
    return m.group(1) if m else None


def set_attr(tag: str, name: str, value: str) -> str:
    if attr(tag, name) is not None:
        return re.sub(r'\b%s\s*=\s*"[^"]*"' % re.escape(name), lambda m: '%s="%s"' % (name, value), tag, count=1, flags=re.I)
    return re.sub(r'\s*/?>$', lambda m: ' %s="%s">' % (name, value), tag, count=1)


def drop_attr(tag: str, name: str) -> str:
    return re.sub(r'\s+%s\s*=\s*"[^"]*"' % re.escape(name), '', tag, count=1, flags=re.I)


def hero_master(src: str, srcset: str | None):
    """(slug, url of the best copy to start from)."""
    src = htmllib.unescape(src)
    m = re.match(r'https://images\.unsplash\.com/(photo-[\w-]+)', src)
    if m:
        return 'u-' + m.group(1)[6:], 'https://images.unsplash.com/%s?w=1600&q=90&fm=jpg&fit=max' % m.group(1)
    best = src
    if srcset:
        cands = [c.strip().split() for c in htmllib.unescape(srcset).split(',') if c.strip()]
        cands = [(int(c[1][:-1]), c[0]) for c in cands if len(c) == 2 and c[1].endswith('w')]
        if cands:
            best = max(cands)[1]
    stem = re.sub(r'-\d+$', '', Path(best.split('?')[0]).stem)
    return 'w-' + re.sub(r'[^a-z0-9-]+', '-', stem.lower()), best


def hero_variants(slug: str, url: str):
    """Make the files once; returns (widths, width, height) with height for the 1200 (or largest) copy."""
    from PIL import Image
    out_dir = ROOT / 'images' / 'hero'
    ext = '.jpg' if 'unsplash' in url else Path(url.split('?')[0]).suffix
    master = Image.open(io.BytesIO(fetch(url, CACHE / 'hero-masters' / (slug + ext)))).convert('RGB')
    widths = [w for w in HERO_WIDTHS if w <= master.width] or [master.width]
    for w in widths:
        h = round(master.height * w / master.width)
        im = None
        for fmt, q, kw in (('avif', AVIF_Q, {'speed': 4}), ('webp', WEBP_Q, {'method': 6})) + \
                ((('jpg', JPEG_Q, {'optimize': True, 'progressive': True}),) if w == widths[-1] else ()):
            dest = out_dir / f'{slug}-{w}.{fmt}'
            if dest.exists():
                continue
            im = im or master.resize((w, h), Image.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, 'JPEG' if fmt == 'jpg' else fmt.upper(), quality=q, **kw)
            write_if_changed(dest, buf.getvalue())
    top = widths[-1]
    return widths, top, round(master.height * top / master.width)


def rewrite_heroes(path: Path, text: str) -> str:
    preload = []

    def repl(m):
        tag = m.group(0)
        src, style = attr(tag, 'src') or '', attr(tag, 'style') or ''
        if not REMOTE_HERO_RE.match(htmllib.unescape(src)) or 'max-height' not in style:
            return tag
        slug, url = hero_master(src, attr(tag, 'srcset'))
        try:
            widths, w, h = hero_variants(slug, url)
        except Exception as e:  # network or decode problem: leave the tag as it is
            notes.append(f'{path.relative_to(ROOT)}: could not fetch {url} ({e})')
            return tag
        base = f'/images/hero/{slug}'
        fixed_height = attr(tag, 'height') is not None and 'height:auto' not in style.replace(' ', '')
        # A photo with a fixed 400 px box is cropped from a wider picture on phones, so it
        # needs the largest copy. Otherwise a phone gets about 2.3x its screen width.
        sizes = '(max-width: 700px) 150vw, 100vw' if fixed_height else '(max-width: 700px) 70vw, 100vw'
        srcset = lambda fmt: ', '.join(f'{base}-{x}.{fmt} {x}w' for x in widths)
        img = drop_attr(drop_attr(tag, 'srcset'), 'sizes')
        img = set_attr(img, 'src', f'{base}-{w}.jpg')
        if not fixed_height:
            img = set_attr(set_attr(img, 'width', str(w)), 'height', str(h))
            if 'height:auto' not in style.replace(' ', ''):
                img = set_attr(img, 'style', re.sub(r'^(\s*width:\s*100%;?)', lambda s: s.group(1).rstrip(';') + ';height:auto;', style) if re.match(r'\s*width:\s*100%', style) else 'height:auto;' + style)
        img = set_attr(set_attr(set_attr(img, 'loading', 'eager'), 'fetchpriority', 'high'), 'decoding', 'async')
        if not preload:
            preload.append('<link rel="preload" as="image" type="image/avif" imagesrcset="%s" imagesizes="%s" fetchpriority="high" data-ff-hero>'
                           % (srcset('avif'), sizes))
        return ('<picture style="display:contents"><source style="display:none" type="image/avif" srcset="%s" sizes="%s"><source style="display:none" type="image/webp" srcset="%s" sizes="%s">%s</picture>'
                % (srcset('avif'), sizes, srcset('webp'), sizes, img))

    new = IMG_RE.sub(repl, text)
    if preload:
        new = HERO_PRELOAD_RE.sub('', new)
        anchor = re.search(r'[ \t]*<link rel="preload" href="/fonts/', new) or re.search(r'[ \t]*</head>', new)
        new = new[:anchor.start()] + preload[0] + '\n' + new[anchor.start():]
    return new


# ───────────────────────────── 3. local pictures ─────────────────────────────

PICTURE_SPAN_RE = re.compile(r'<picture\b.*?</picture>', re.S | re.I)


def rewrite_local_images(path: Path, text: str) -> str:
    from PIL import Image
    spans = [m.span() for m in PICTURE_SPAN_RE.finditer(text)]

    def repl(m):
        if any(a <= m.start() < b for a, b in spans):
            return m.group(0)
        tag = m.group(0)
        src = attr(tag, 'src') or ''
        if not re.search(r'\.(jpe?g|png)$', src, re.I) or re.match(r'^(https?:)?//', src) or "'" in src or '+' in src:
            return tag
        file = (ROOT / src.lstrip('/')) if src.startswith('/') else (path.parent / src).resolve()
        try:
            rel = file.relative_to(ROOT / 'images')
        except ValueError:
            return tag
        if not file.exists() or rel.parts[0] in ('opt', 'hero'):
            return tag
        stem = '-'.join(rel.with_suffix('').parts)
        im = None
        made = {}
        for fmt, q, kw in (('avif', AVIF_Q, {'speed': 4}), ('webp', WEBP_Q, {'method': 6})):
            dest = ROOT / 'images' / 'opt' / f'{stem}.{fmt}'
            if not dest.exists():
                im = im or Image.open(file)
                if im.mode not in ('RGB', 'RGBA'):
                    im = im.convert('RGBA' if 'transparency' in im.info or im.mode in ('LA', 'P') else 'RGB')
                buf = io.BytesIO()
                im.save(buf, fmt.upper(), quality=q if file.suffix.lower() != '.png' else max(q, 80), **kw)
                if len(buf.getvalue()) >= file.stat().st_size:
                    made[fmt] = None  # no gain: skip this format
                    continue
                write_if_changed(dest, buf.getvalue())
            made[fmt] = f'/images/opt/{stem}.{fmt}'
        sources = ''.join('<source style="display:none" type="image/%s" srcset="%s">' % (f, u) for f, u in made.items() if u)
        return f'<picture style="display:contents">{sources}{tag}</picture>' if sources else tag

    return IMG_RE.sub(repl, text)


def hide_sources(text: str) -> str:
    """<picture style="display:contents"> lets the <img> keep its place in the layout, but browsers
    do not hide <source> by default: inside a flex or grid parent with a gap, each one took a gap
    (the header logo sat 24 px too far right). Every <source> in such a picture gets display:none;
    which file the browser picks is not affected."""
    def fix(m):
        return re.sub(r'<source (?!style=)', '<source style="display:none" ', m.group(0))
    return re.sub(r'<picture style="display:contents">.*?</picture>', fix, text, flags=re.S)


# ───────────────────────────── 4. names for icon-only controls ─────────────────────────────

BUTTON_LABELS = {'mobile-toggle': 'Open menu', 'mobile-menu-close': 'Close menu'}
BUTTON_RE = re.compile(r'<button\b[^>]*>', re.I)
MAP_FRAME_RE = re.compile(r'<iframe\b[^>]*\bsrc="https://www\.google\.com/maps/embed[^>]*>', re.I)
MAP_FRAME_TITLE = 'Frost Fire Heating And Cooling Service Area'


def add_names(text: str) -> str:
    def button(m):
        tag = m.group(0)
        if attr(tag, 'aria-label') is not None:
            return tag
        classes = (attr(tag, 'class') or '').split()
        label = next((BUTTON_LABELS[c] for c in classes if c in BUTTON_LABELS), None)
        return tag.replace('<button', '<button aria-label="%s"' % label, 1) if label else tag

    def frame(m):
        tag = m.group(0)
        return tag if attr(tag, 'title') is not None else tag.replace('<iframe', '<iframe title="%s"' % MAP_FRAME_TITLE, 1)

    return MAP_FRAME_RE.sub(frame, BUTTON_RE.sub(button, text))


# ───────────────────────────── run ─────────────────────────────

def main():
    pages = {p: p.read_text('utf-8') for p in site_files('.html')}
    original = dict(pages)
    css_len, fonts = build_icons(pages)
    for p in list(pages):
        pages[p] = add_names(hide_sources(rewrite_local_images(p, rewrite_heroes(p, pages[p]))))
    n = 0
    for p, text in pages.items():
        if text != original[p]:
            n += 1
            write_if_changed(p, text)
    print(f'icons: {css_len} bytes of CSS per page, fonts: {", ".join(sorted(fonts.values()))}')
    print(f'pages {"needing a rewrite" if CHECK else "rewritten"}: {n} of {len(pages)}')
    for note in notes:
        print('NOTE:', note)
    if CHECK and changed_files:
        print('pending:', *changed_files[:40], sep='\n  ')
        sys.exit(1)


if __name__ == '__main__':
    main()
