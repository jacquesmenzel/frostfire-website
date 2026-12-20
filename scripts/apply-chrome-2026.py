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
    <!--ff:footer--><!--/ff:footer-->                         scripts/partials/footer.html (+ phone bar,
                                                               + the coupon "Claim" script)
The page body also needs class="ff-page ff-has-bar" and the Sunday head script (see index.html).

All-pages plan (not run yet; home page only in this pass)
---------------------------------------------------------
Pages and the generator that writes each (158 .html files):
  services/*.html (29)       scripts/publish-service-page.mjs (+ seo-batch-services.mjs data)
  service-areas/*.html (20)  scripts/publish-city-page.mjs (+ seo-batch-publish.mjs)
  areas/*.html (51)          scripts/publish-local-seo-page.mjs, areas/index via publish-local-seo-batch.mjs
  blog/*.html (26)           scripts/publish-blog-post.mjs, publish-blog-guide.mjs, publish-blog-guides-batch.mjs
  guides/*.html (12), our-work.html   scripts/build-guides.py, build-our-work.py (template = services/heating-repair.html)
  root pages (14: about, contact, reviews, services, service-areas, calculator, 404, prototypes...),
  lp/* (5), gmb/* (1)        hand-written, no generator
Each generator writes its own <header class="header">..., mobile menu, <footer class="footer">...
and floating CTA inline, and copies its CSS from an existing page (clayton-nc.html, commercial.html).
Steps:
  1. In each generator's page template replace the old header/mobile-menu block with
     <!--ff:header light--><!--/ff:header-->, the footer + floating CTA with <!--ff:footer--><!--/ff:footer-->,
     add <!--ff:coupon--><!--/ff:coupon--> where the page has its offer/CTA box, add the Sunday script
     + font preload to <head>, and class="ff-page ff-has-bar" on <body>. Old pages keep their own
     body CSS; the new pieces are all prefixed ff- so they do not collide.
  2. Shared CSS: for content pages link /css/site-2026.css (cached across pages) instead of inlining;
     keep inlining only on landing pages (home, lp/*) where first-visit speed matters most.
  3. Run each generator, then this script, then scripts/speed-pass.py (it leaves .webp alone).
  4. Hand-written pages (root, lp, gmb): a one-time migration (--migrate, to write) that swaps the
     old <header class="header">..</header>, <div class="mobile-menu">..</div>,
     <footer class="footer">..</footer> and <div class="floating-cta">..</div> for markers.
  5. Watch: scripts/seo-batch-publish.mjs upsertIndexAreaTags() still patches index.html with
     old-style area tags if 'knightdale-nc.html' is missing; retire that function before running it.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTIALS = ROOT / 'scripts' / 'partials'
SKIP_DIRS = {'.git', '.wrangler', 'node_modules', '__pycache__', 'scripts'}
MARKER = re.compile(r'<!--ff:(css|header|coupon|footer)((?: [\w.-]+)*)-->(.*?)<!--/ff:\1-->', re.S)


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
    return html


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
    for p in pages(names):
        text = p.read_text('utf-8')
        if '<!--ff:' not in text:
            continue
        new = apply(text)
        if new != text:
            stale.append(str(p.relative_to(ROOT)))
            if not check:
                p.write_text(new, 'utf-8')
    print(('stale: ' if check else 'updated: ') + (', '.join(stale) or 'none'))
    return 1 if check and stale else 0


if __name__ == '__main__':
    sys.exit(main())
