#!/usr/bin/env python3
"""Fill the 2026 shared pieces (header, footer + phone bar, coupon, inlined CSS) into pages.

    python3 scripts/apply-chrome-2026.py                 # every .html page that has markers
    python3 scripts/apply-chrome-2026.py index.html      # only these pages
    python3 scripts/apply-chrome-2026.py --check         # report pages whose pieces are stale, exit 1

A page opts in with empty markers; this script writes the current partial between them, so a
change to a partial or to css/*.css reaches every page on the next run (safe to re-run):

    <!--ff:css site-2026.css home-2026.css--><!--/ff:css-->   css/<files> inlined as one <style>
    <!--ff:header dark--><!--/ff:header-->                    scripts/partials/header.html (dark|light)
    <!--ff:coupon--><!--/ff:coupon-->                         scripts/partials/coupon.html (any number)
    <!--ff:financing ac-repair--><!--/ff:financing-->         scripts/partials/financing.html (Wisetack
                                                               callout + required disclosure, see /financing)
    <!--ff:footer--><!--/ff:footer-->                         scripts/partials/footer.html (+ phone bar,
                                                               + the coupon "Claim" script)
The page body also needs class="ff-page ff-has-bar" and the Sunday head script (see index.html).

Rolling out (done 12/20 on branch redesign-2026-12)
--------------------------------------------------
    python3 scripts/apply-chrome-2026.py --migrate           # every page still on the old chrome
    python3 scripts/apply-chrome-2026.py --migrate a.html    # only these pages

--migrate converts a page that has the old chrome and no markers yet (idempotent, content untouched):
  - the first <header>...</header> becomes <!--ff:header light-->, the old utility bar above it
    (<div class="top-bar"> / <div class="top">), the round call button (a.mobile-call-btn), the
    landing pages' bottom call bar (div.callbar), the old phone menu
    (<div class="mobile-menu">) and floating call bar (<div class="floating-cta">) are removed,
    the last <footer>...</footer> becomes <!--ff:footer-->;
  - <head> gets the Sunday script and <!--ff:css site-2026.css--> (inlined last, so the
    ff- rules win over the page's own CSS); <body> gets class ff-has-bar;
  - text, schema, canonical, meta and every <script> stay exactly as they were.
Pages without an old <header> (404, mockups, prototypes, gmb) are left alone.

The page generators (publish-service-page.mjs, publish-city-page.mjs, publish-local-seo-page.mjs,
publish-blog-post.mjs, publish-blog-guide.mjs, build-guides.py, build-our-work.py ...) still write
the old chrome. scripts/normalize-urls.py, which runs after every publish, now runs
"apply-chrome-2026.py --migrate" too, so a regenerated page is switched over in the same pass.
Pages that were hand-written (<!-- ff:hand-written -->) are skipped by the generators already.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTIALS = ROOT / 'scripts' / 'partials'
SKIP_DIRS = {'.git', '.wrangler', 'node_modules', '__pycache__', 'scripts'}
MARKER = re.compile(r'<!--ff:(css|header|coupon|financing|footer)((?: [\w.-]+)*)-->(.*?)<!--/ff:\1-->', re.S)


def minify_css(css: str) -> str:
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    css = re.sub(r'\s+', ' ', css)
    css = re.sub(r'\s*([{};,>])\s*', r'\1', css)
    return css.replace(';}', '}').strip()


def piece(kind: str, args: list[str]) -> str:
    if kind == 'css':
        css = ''.join((ROOT / 'css' / name).read_text('utf-8') for name in args)
        return '<style>' + minify_css(css) + '</style>'
    html = (PARTIALS / f'{kind}.html').read_text('utf-8').strip()
    if kind == 'header':
        html = html.replace('{{variant}}', args[0] if args else 'light')
    if kind == 'coupon':  # <!--ff:coupon <location> [big]-->
        html = html.replace('{{location}}', args[0] if args else 'page')
        html = html.replace('{{class}}', ' ff-coupon--big' if 'big' in args[1:] else '')
    if kind == 'financing':  # <!--ff:financing <location>-->
        html = html.replace('{{location}}', args[0] if args else 'page')
    return html


SUNDAY_SCRIPT = ("<script>try{document.documentElement.classList.toggle('is-sunday',new Intl.DateTimeFormat"
                 "('en-US',{timeZone:'America/New_York',weekday:'short'}).format(new Date())==='Sun')}catch{}</script>")
OLD_BLOCKS = (re.compile(r'<div class="mobile-menu"[^>]*>'), re.compile(r'<div class="floating-cta"[^>]*>'))


def cut_div(text: str, start: int) -> int:
    """End index of the <div> that opens at `start` (nested divs counted)."""
    depth, i = 0, start
    for m in re.compile(r'<div\b|</div>').finditer(text, start):
        depth += 1 if m.group(0) == '<div' else -1
        if depth == 0:
            return m.end()
    raise ValueError('unbalanced <div> at %d' % start)


TOP_BAR = re.compile(r'<div class="(?:top-bar|top)"[^>]*>')


CALL_FABS = (re.compile(r'<a\b[^>]*class="mobile-call-btn"[^>]*>.*?</a>\s*', re.S),)
CALL_BARS = re.compile(r'<div class="callbar"[^>]*>')


def strip_top_bars(text: str) -> str:
    """Remove old chrome the 2026 phone bar replaces: the utility bar between <body> and the header,
    the round call button (a.mobile-call-btn) and the landing pages' own bottom call bar (div.callbar)."""
    for rx in CALL_FABS:
        text = rx.sub('', text)
    while (m := CALL_BARS.search(text)):
        text = text[:m.start()] + text[cut_div(text, m.start()):]
    while True:
        hdr = text.find('<!--ff:header')
        body = text.find('<body')
        m = TOP_BAR.search(text, body if body >= 0 else 0)
        if not m or hdr < 0 or m.start() > hdr:
            return text
        text = text[:m.start()] + text[cut_div(text, m.start()):]


def migrate(text: str) -> str | None:
    """Old chrome -> markers. None when the page has no old header or is already converted."""
    if '<!--ff:header' in text:
        new = strip_top_bars(text)
        return new if new != text else None
    h = re.search(r'<header\b[^>]*>.*?</header>', text, re.S)
    if not h:
        return None
    text = text[:h.start()] + '<!--ff:header light--><!--/ff:header-->' + text[h.end():]
    text = strip_top_bars(text)
    for rx in OLD_BLOCKS:
        while (m := rx.search(text)):
            end = cut_div(text, m.start())
            text = text[:m.start()] + text[end:]
    feet = list(re.finditer(r'<footer\b[^>]*>.*?</footer>', text, re.S))
    if feet:
        f = feet[-1]
        text = text[:f.start()] + '<!--ff:footer--><!--/ff:footer-->' + text[f.end():]
    else:
        text = text.replace('</body>', '<!--ff:footer--><!--/ff:footer-->\n</body>', 1)
    head_add = ''
    if "classList.toggle('is-sunday'" not in text:
        head_add += SUNDAY_SCRIPT + '\n'
    head_add += '<!--ff:css site-2026.css--><!--/ff:css-->\n'
    text = text.replace('</head>', head_add + '</head>', 1)

    def body(m):
        tag = m.group(0)
        if 'ff-has-bar' in tag:
            return tag
        if re.search(r'\bclass="', tag):
            return re.sub(r'\bclass="', 'class="ff-has-bar ', tag, count=1)
        return tag[:-1] + ' class="ff-has-bar">'
    return re.sub(r'<body\b[^>]*>', body, text, count=1)


def apply(text: str) -> str:
    def repl(m):
        args = m.group(2).split()
        return f'<!--ff:{m.group(1)}{m.group(2)}-->{piece(m.group(1), args)}<!--/ff:{m.group(1)}-->'
    return MARKER.sub(repl, text)


def pages(names: list[str]):
    if names:
        return [ROOT / n for n in names]
    return [p for p in sorted(ROOT.rglob('*.html')) if not (set(p.relative_to(ROOT).parts) & SKIP_DIRS)]


def main() -> int:
    check = '--check' in sys.argv
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    stale = []
    migrated = []
    for p in pages(names):
        text = p.read_text('utf-8')
        if '--migrate' in sys.argv and not check:
            new = migrate(text)
            if new is not None:
                text = new
                migrated.append(str(p.relative_to(ROOT)))
                p.write_text(text, 'utf-8')
        if '<!--ff:' not in text:
            continue
        new = apply(text)
        if new != text:
            stale.append(str(p.relative_to(ROOT)))
            if not check:
                p.write_text(new, 'utf-8')
    if migrated:
        print('migrated %d: %s' % (len(migrated), ', '.join(migrated)))
    print(('stale: ' if check else 'updated: ') + ('%d pages' % len(stale) if len(stale) > 12 else ', '.join(stale) or 'none'))
    return 1 if check and stale else 0


if __name__ == '__main__':
    sys.exit(main())
