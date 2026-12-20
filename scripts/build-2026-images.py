#!/usr/bin/env python3
"""Real job photos for the 2026 design, as small WebP files in /images/2026/.

    python3 scripts/build-2026-images.py [--src ~/Documents/forgeflow-reports/website-redesign-2026-12-19]

Sources are the owner-approved originals (final/01-16 and photos-pool/), never stock and never
the Lovable CDN copies. Each photo gets a 480 px and a 960 px wide WebP (same aspect as the
original; the page crops with object-fit). The hero gets fixed crops: 480x720 and 800x1200
portrait (2:3) for phones, 1440x960 landscape for desktop. Safe to re-run: existing files are
rebuilt only with --force. Needs Pillow.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'images' / '2026'
ARGS = sys.argv[1:]
SRC = Path(ARGS[ARGS.index('--src') + 1]).expanduser() if '--src' in ARGS else \
    Path.home() / 'Documents' / 'forgeflow-reports' / 'website-redesign-2026-12-19'
FORCE = '--force' in ARGS
Q = 62
HERO_Q = 38  # sits under a 60-75 % navy veil; detail is not visible

# slug -> source file (relative to SRC). Slugs match the Lovable photo ids.
PHOTOS = {
    '01-lennox-condenser-on-pad': 'final/01-lennox-condenser-on-pad.jpg',
    '02-new-lennox-condenser-install': 'final/02-new-lennox-condenser-install.jpg',
    '03-new-condenser-new-concrete-pad': 'final/03-new-condenser-new-concrete-pad.jpg',
    '04-lennox-packaged-unit-install': 'final/04-lennox-packaged-unit-install.jpg',
    '06-walk-in-cooler-evaporator': 'final/06-walk-in-cooler-evaporator.jpg',
    '07-rooftop-unit-morning': 'final/07-rooftop-unit-morning.jpg',
    '10-lennox-furnace-attic-drain-pan': 'final/10-lennox-furnace-attic-drain-pan.jpg',
    '11-lennox-furnace-attic-flue': 'final/11-lennox-furnace-attic-flue.jpg',
    '13-horizontal-lennox-furnace-attic': 'final/13-horizontal-lennox-furnace-attic.jpg',
    '14-condenser-on-pad-daylight': 'final/14-condenser-on-pad-daylight.jpg',
    '15-compressor-wiring-close-up': 'final/15-compressor-wiring-close-up.jpg',
    '16-aaon-rooftop-unit': 'final/16-aaon-rooftop-unit.jpg',
    # Pool photos (Lovable P1..P8 and named home photos), matched by index.csv description.
    'p1-heat-pump-morrisville': 'photos-pool/heat-pump/heat-pump-morrisville-2026-07-95b45f31.jpg',
    'p2-rooftop-unit-blue-sky': 'photos-pool/rooftop-commercial/rooftop-commercial-greensboro-2026-07-a156d4ba.jpg',
    'p3-gas-furnace-crawlspace-raleigh': 'photos-pool/gas-furnace/gas-furnace-raleigh-2026-06-e3afbcc8.jpg',
    'p5-furnace-burners-raleigh': 'photos-pool/gas-furnace/gas-furnace-raleigh-2026-11-300b2ff0.jpg',
    'p6-coil-cleaning-apex': 'photos-pool/technician-at-work/technician-at-work-apex-2026-07-37abfaff.jpg',
    'p7-air-handler-attic-raleigh': 'photos-pool/air-handler-coil/air-handler-coil-raleigh-2026-11-d5fdefd9.jpg',
    'p8-ac-condenser-raleigh': 'photos-pool/ac-condenser/ac-condenser-raleigh-2026-07-f9034e6d.jpg',
    'heat-pump-new-lennox-raleigh': 'photos-pool/heat-pump/heat-pump-raleigh-2026-11-85570522.jpg',
    'heat-pump-lennox-morrisville': 'photos-pool/heat-pump/heat-pump-morrisville-2026-10-a5979dbc.jpg',
    'ductwork-crawlspace': 'photos-pool/ductwork/ductwork-raleigh-2026-06-c74a1508.jpg',
    'smart-thermostat': 'photos-pool/thermostat-controls/thermostat-controls-apex-2026-07-ce3277e7.jpg',
    'walk-in-cooler-fan': 'photos-pool/refrigeration/refrigeration-garner-2026-12-1362c692.jpg',
    'walk-in-evaporator-open': 'photos-pool/refrigeration/refrigeration-clayton-2026-12-0f97926c.jpg',
    'rooftop-unit-storm-clouds': 'photos-pool/rooftop-commercial/rooftop-commercial-cary-2026-07-0e5e5a7d.jpg',
    'rooftop-unit-compressors': 'photos-pool/rooftop-commercial/rooftop-commercial-boone-2026-11-1119672f.jpg',
}
HERO = 'final/01-lennox-condenser-on-pad.jpg'
LOGO = ROOT / 'images' / 'frostfire-logo-160.png'


def load(rel: str) -> Image.Image:
    im = ImageOps.exif_transpose(Image.open(SRC / rel))
    return im.convert('RGB')


def save(im: Image.Image, name: str, q: int = Q) -> None:
    dest = OUT / name
    if dest.exists() and not FORCE:
        return
    im.save(dest, 'WEBP', quality=q, method=6)
    print(f'{name}: {im.size[0]}x{im.size[1]} {dest.stat().st_size // 1024} KB')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sizes = {}
    for slug, rel in PHOTOS.items():
        im = load(rel)
        for w in (480, 960):
            h = round(im.height * w / im.width)
            save(im.resize((w, h), Image.LANCZOS), f'{slug}-{w}.webp')
            sizes[slug] = (960, round(im.height * 960 / im.width))
    hero = load(HERO)
    for w, h in ((480, 720), (800, 1200)):
        # A slight blur is invisible under the phone veil and halves the bytes of the LCP image.
        im = ImageOps.fit(hero, (w, h), Image.LANCZOS, centering=(0.5, 0.5)).filter(ImageFilter.GaussianBlur(1.2))
        save(im, f'hero-{w}.webp', HERO_Q)
    im = ImageOps.fit(hero, (1440, 960), Image.LANCZOS, centering=(0.5, 0.55)).filter(ImageFilter.GaussianBlur(0.5))
    save(im, 'hero-1440.webp', HERO_Q)
    logo = Image.open(LOGO).convert('RGBA')
    dest = OUT / 'logo-80.webp'
    if FORCE or not dest.exists():
        logo.resize((80, 80), Image.LANCZOS).save(dest, 'WEBP', quality=90, method=6)
    # Intrinsic sizes of the 960 files, for width/height attributes in the HTML.
    for slug, (w, h) in sizes.items():
        print(f'{slug} 960x{h}')


if __name__ == '__main__':
    main()
