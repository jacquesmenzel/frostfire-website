#!/usr/bin/env python3
"""Real job photos at the top of the town / neighbourhood pages (no stock).

    ~/.cache/frostfire-site/venv/bin/python scripts/area-hero-photos.py          # rewrite pages
    ~/.cache/frostfire-site/venv/bin/python scripts/area-hero-photos.py --check  # list pages still on stock

Until 12/20 about 61 town pages opened with an Unsplash photo of a New York street
(u-1449824913935...). This swaps it for an owner-approved Frost Fire job photo from the
photo pool (~/Documents/forgeflow-reports/website-redesign-2026-12-19/photos-pool, see its
index.csv), preferring a job in that town or the nearest town we have photos from, and
spreading photos so neighbouring pages don't all show the same one.

Alt text always names the town the photo was really taken in (never the page's town if
they differ). Each photo is cropped to 4:3 and written to /images/hero/ as AVIF + WebP at
480/720/960/1200 px plus a 1200 px JPEG, the same pattern speed-pass.py uses, and shown with
the real-photo hero style already used on /service-areas/raleigh-nc.

It also writes scripts/hero-photos.json, which the page generators read (scripts/real-hero.mjs)
so a regenerated page can't bring the stock photo back.
"""
from __future__ import annotations

import csv
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POOL = Path.home() / 'Documents' / 'forgeflow-reports' / 'website-redesign-2026-12-19' / 'photos-pool'
OUT = ROOT / 'images' / 'hero'
MANIFEST = ROOT / 'scripts' / 'hero-photos.json'
WIDTHS = (480, 720, 960, 1200)
AVIF_Q, WEBP_Q, JPEG_Q = 62, 80, 82
CHECK = '--check' in sys.argv
SITE = 'https://frostfirehvacr.com'

MONTHS = 'January February March April May June July August September October November December'.split()

# key -> (pool file, what is in the picture, vertical focus 0..1 for the 4:3 crop)
PHOTOS = {
    'cl-condenser': ('ac-condenser/ac-condenser-clayton-2026-06-872cb120.jpg', 'Older air conditioner condenser on a pad beside tan siding', .5),
    'cl-heat-pump-deck': ('heat-pump/heat-pump-clayton-2026-07-dadfc761.jpg', 'Goodman heat pump on a pad beside siding under a deck', .5),
    'cl-heat-pump-rheem': ('heat-pump/heat-pump-clayton-2026-06-543d74d8.jpg', 'Rheem heat pump on a pad beside tan siding, seen from above', .5),
    'cl-a-coil': ('air-handler-coil/air-handler-coil-clayton-2026-09-76304130.jpg', 'Evaporator A-coil exposed with the access panel off', .5),
    'cl-zone-damper': ('ductwork/ductwork-clayton-2026-12-051291e4.jpg', 'Honeywell zone damper actuator on foil-wrapped ductwork', .5),
    'cl-thermostat': ('thermostat-controls/thermostat-controls-clayton-2026-06-e45dffb1.jpg', 'Honeywell thermostat in cooling mode', .5),
    'cl-capacitor': ('electrical/electrical-clayton-2026-07-328baf44.jpg', 'Run capacitor and wiring inside an outdoor unit', .5),
    'cl-contactor': ('electrical/electrical-clayton-2026-07-f05b2e61.jpg', 'Worn, pitted contactor inside an outdoor unit', .5),
    'ra-condenser-mulch': ('ac-condenser/ac-condenser-raleigh-2026-07-f9034e6d.jpg', 'Goodman condenser on a pad in a stone-edged mulch bed beside white siding', .5),
    'ra-condenser-amana': ('ac-condenser/ac-condenser-raleigh-2026-07-1c88308c.jpg', 'Amana condenser on a concrete pad beside white siding', .5),
    'ra-heat-pump-new': ('heat-pump/heat-pump-raleigh-2026-11-85570522.jpg', 'New Lennox heat pump on a new pad beside white siding', .5),
    'ra-furnace-crawl': ('gas-furnace/gas-furnace-raleigh-2026-06-e3afbcc8.jpg', 'New Lennox gas furnace on blocks in a sealed crawlspace', .5),
    'ra-furnace-attic': ('gas-furnace/gas-furnace-raleigh-2026-11-f22c5635.jpg', 'Lennox gas furnace with flue collar on an attic platform', .45),
    'ra-burners': ('gas-furnace/gas-furnace-raleigh-2026-11-300b2ff0.jpg', 'Gas furnace burners lit, flame visible through the burner box', .5),
    'ra-trane-furnace': ('gas-furnace/gas-furnace-raleigh-2026-12-eafeb31b.jpg', 'Trane XB80 gas furnace, front panel', .5),
    'ra-air-handler-attic': ('air-handler-coil/air-handler-coil-raleigh-2026-11-d5fdefd9.jpg', 'New horizontal Lennox air handler under attic rafters', .5),
    'ra-air-handler-crawl': ('air-handler-coil/air-handler-coil-raleigh-2026-06-f3c74949.jpg', 'Air handler in a sealed crawlspace with drain, float switch and flex duct', .5),
    'ra-ductwork': ('ductwork/ductwork-raleigh-2026-06-c74a1508.jpg', 'Flex duct runs and trunk line in a sealed crawlspace', .5),
    'ra-packaged-rheem': ('packaged-unit/packaged-unit-raleigh-2026-07-8b168108.jpg', 'Rheem packaged unit on a timber platform beside white siding', .5),
    'ra-packaged-goodman': ('packaged-unit/packaged-unit-raleigh-2026-07-bb6fb96e.jpg', 'Goodman packaged unit with supply and return ducts into the house', .5),
    'ra-coil-cleaning': ('technician-at-work/technician-at-work-raleigh-2026-07-326e59f1.jpg', 'Condenser coil being cleaned with foaming cleaner, panels off', .5),
    'ca-condenser-ferns': ('ac-condenser/ac-condenser-cary-2026-07-f39fc5f4.jpg', 'Goodman condenser on a concrete pad among ferns', .5),
    'ca-furnace-new': ('gas-furnace/gas-furnace-cary-2026-11-cebfdb1b.jpg', 'New Lennox gas furnace and coil in an attic with flue and drain lines', .45),
    'ca-furnace-carrier': ('gas-furnace/gas-furnace-cary-2026-07-dca2b8c1.jpg', 'Horizontal Carrier gas furnace in an attic with flue and gas manifold', .5),
    'du-air-handler-crawl': ('air-handler-coil/air-handler-coil-durham-2026-11-6847ccbe.jpg', 'Air handler hung in a crawlspace over a vapor barrier', .5),
    'du-furnace-attic': ('gas-furnace/gas-furnace-durham-2026-11-5f0604c5.jpg', 'Horizontal Carrier gas furnace in an attic under the rafters', .5),
    'du-packaged': ('packaged-unit/packaged-unit-durham-2026-07-de8f3426.jpg', 'Comfortmaker packaged unit on a concrete pad beside a white brick wall', .5),
    'ap-condenser': ('ac-condenser/ac-condenser-apex-2026-07-3d2951be.jpg', 'Lennox condenser on a concrete pad beside gray siding', .55),
    'ap-furnace-attic': ('gas-furnace/gas-furnace-apex-2026-07-95381647.jpg', 'Horizontal gas furnace and coil in an attic with flue and drain piping', .5),
    'ap-furnace-attic-2': ('gas-furnace/gas-furnace-apex-2026-10-e870744d.jpg', 'Horizontal gas furnace in an attic with gas line and flue', .5),
    'mo-condenser-fence': ('ac-condenser/ac-condenser-morrisville-2026-07-95b45f31.jpg', 'Lennox condenser on a pad between shrubs in front of a white fence', .55),
    'mo-heat-pump-startup': ('heat-pump/heat-pump-morrisville-2026-10-a5979dbc.jpg', 'New Lennox heat pump during start-up, gauge hoses on top', .5),
    'wf-condenser': ('ac-condenser/ac-condenser-wake-forest-2026-07-dd02f858.jpg', 'Lennox condenser surrounded by green shrubs', .5),
    'wf-coil-cabinet': ('air-handler-coil/air-handler-coil-wake-forest-2026-06-0c74eaab.jpg', 'Lennox coil cabinet in an attic with refrigerant and drain lines', .5),
    'wf-plenum': ('ductwork/ductwork-wake-forest-2026-12-81e18d10.jpg', 'Attic supply plenum with flex duct take-offs', .5),
    'wf-thermostat': ('thermostat-controls/thermostat-controls-wake-forest-2026-07-a58a4d61.jpg', 'Honeywell T6 Pro thermostat in cooling mode', .5),
    'lo-condenser': ('ac-condenser/ac-condenser-louisburg-2026-07-f9ad821d.jpg', 'Newer Carrier condenser beside the rusted old unit, brick wall behind', .5),
    'fv-condenser': ('ac-condenser/ac-condenser-fuquay-varina-2026-08-50852a9e.jpg', 'Goodman condenser against siding and a brick foundation', .5),
    'fv-air-handler': ('air-handler-coil/air-handler-coil-fuquay-varina-2026-11-3406a55e.jpg', 'Air handler in an attic with insulated refrigerant lines', .5),
    'fv-heat-pump': ('heat-pump/heat-pump-fuquay-varina-2026-11-5d201314.jpg', 'Goodman heat pump beside a brown-sided house', .55),
    'hs-air-handler': ('air-handler-coil/air-handler-coil-holly-springs-2026-07-211c0087.jpg', 'Air handler and furnace section on an attic platform', .5),
    'we-condenser-new': ('ac-condenser/ac-condenser-wendell-2026-07-8e956b0c.jpg', 'New condenser on a new concrete pad in mulch beside a driveway', .5),
    'kn-furnace': ('gas-furnace/gas-furnace-knightdale-2026-06-6eb5d46e.jpg', 'Lennox gas furnace cabinet in an attic', .5),
    'ro-contactor': ('electrical/electrical-rolesville-2026-10-23525e35.jpg', 'Single-pole contactor inside an outdoor unit', .5),
    'ga-contactor': ('electrical/electrical-garner-2026-06-658d697c.jpg', 'New three-pole contactor wired into a commercial unit cabinet', .5),
    'ra-tech-rinse': ('technician-at-work/technician-at-work-raleigh-2026-07-7cec557b.jpg', 'Frost Fire technician rinsing a packaged unit coil with a hose', .5),
    'ra-blower-dirty': ('before-after/before-after-raleigh-2026-12-pair3-before-e80dc74b.jpg', 'Blower wheel packed with dust and debris before cleaning', .5),
    'ra-blower-clean': ('before-after/before-after-raleigh-2026-12-pair3-after-cf5f2fcf.jpg', 'The same blower wheel after cleaning', .5),
    'ra-coil-dirty': ('before-after/before-after-raleigh-2026-07-pair1-before-7d213d76.jpg', 'Condenser coil matted with dirt, top and panels removed for cleaning', .5),
    'ra-thermostat': ('thermostat-controls/thermostat-controls-raleigh-2026-11-225fc13e.jpg', 'Honeywell Home thermostat in heat mode', .5),
    'ra-rooftop-open': ('rooftop-commercial/rooftop-commercial-raleigh-2026-12-8699a4b0.jpg', 'Large rooftop unit with the control cabinet open', .5),
    'ra-rooftop-compressors': ('rooftop-commercial/rooftop-commercial-raleigh-2026-12-45d94af5.jpg', 'Compressor compartment of a rooftop unit: two compressors and filter driers', .5),
    'ca-rooftop-storm': ('rooftop-commercial/rooftop-commercial-cary-2026-07-0e5e5a7d.jpg', 'Rooftop unit on a white roof under storm clouds', .5),
    'ca-condenser-new': ('ac-condenser/ac-condenser-cary-2026-11-0642b535.jpg', 'New Lennox condenser on a new pad beside the second system', .5),
    'gb-rooftop': ('rooftop-commercial/rooftop-commercial-greensboro-2026-07-a156d4ba.jpg', 'Trane rooftop unit with economizer hood on a flat roof', .5),
    'ap-coil-cleaning': ('technician-at-work/technician-at-work-apex-2026-07-37abfaff.jpg', 'Foaming coil cleaner being sprayed onto a condenser coil', .5),
    'mo-tech-gauges': ('technician-at-work/technician-at-work-morrisville-2026-10-ef903fae.jpg', 'Gauges and hoses connected on top of a new condenser during start-up', .5),
    'cl-walk-in-evap': ('refrigeration/refrigeration-clayton-2026-12-0f97926c.jpg', 'Commercial refrigeration evaporator with the cover open: clean coil and two fans', .5),
    'cl-walk-in-top': ('refrigeration/refrigeration-clayton-2026-12-f887c017.jpg', 'Top view into a refrigeration evaporator: two fans and the coil', .5),
    'ga-walk-in-fan': ('refrigeration/refrigeration-garner-2026-12-1362c692.jpg', 'Walk-in cooler evaporator fan and guard', .5),
}

OG_ONLY = {'clayton', 'smithfield', 'benson', 'selma', 'wilsons-mills', 'angier', 'rolesville', 'wendell', 'zebulon'}

CLAYTON = ['cl-condenser', 'cl-heat-pump-deck', 'cl-heat-pump-rheem', 'cl-a-coil', 'cl-zone-damper',
           'cl-thermostat', 'cl-capacitor', 'cl-contactor']
NEAR_CLAYTON = ['we-condenser-new', 'ra-condenser-mulch', 'ra-air-handler-crawl', 'ra-ductwork',
                'ra-condenser-amana', 'ra-packaged-goodman', 'kn-furnace', 'ra-furnace-attic']
HEAT_PUMPS = ['cl-heat-pump-deck', 'cl-heat-pump-rheem', 'ra-heat-pump-new', 'mo-heat-pump-startup', 'fv-heat-pump']
FURNACES = ['ra-burners', 'ra-trane-furnace', 'ra-furnace-crawl', 'kn-furnace']
HARNETT = ['fv-air-handler', 'hs-air-handler', 'ap-furnace-attic', 'ca-furnace-carrier', 'ca-condenser-ferns', 'fv-condenser']

# page -> preferred photos, best first. The first one with the fewest uses so far wins.
PAGES = {
    'service-areas.html': ['ra-condenser-mulch'],
    'service-areas/apex-nc.html': ['ap-condenser'],
    'service-areas/cary-nc.html': ['ca-furnace-new'],
    'service-areas/durham-nc.html': ['du-furnace-attic', 'du-air-handler-crawl'],
    'service-areas/morrisville-nc.html': ['mo-condenser-fence'],
    'service-areas/wake-forest-nc.html': ['wf-condenser'],
    'service-areas/fuquay-varina-nc.html': ['fv-air-handler'],
    'service-areas/holly-springs-nc.html': ['hs-air-handler'],
    'service-areas/knightdale-nc.html': ['kn-furnace'],
    'service-areas/garner-nc.html': ['ra-furnace-crawl'],
    'service-areas/fayetteville-nc.html': ['ra-coil-cleaning'],
    # City pages without a top photo: only their share image (og:image / twitter:image) was stock.
    'service-areas/clayton-nc.html': ['cl-condenser'],
    'service-areas/smithfield-nc.html': ['cl-heat-pump-rheem'],
    'service-areas/benson-nc.html': ['cl-a-coil'],
    'service-areas/selma-nc.html': ['cl-capacitor'],
    'service-areas/wilsons-mills-nc.html': ['cl-zone-damper'],
    'service-areas/angier-nc.html': ['fv-air-handler'],
    'service-areas/rolesville-nc.html': ['ro-contactor'],
    'service-areas/wendell-nc.html': ['we-condenser-new'],
    'service-areas/zebulon-nc.html': ['we-condenser-new'],
    'areas/heat-pump-repair-flowers-plantation-clayton.html': ['cl-heat-pump-deck'],
    'areas/plantation-pointe-clayton-nc.html': ['cl-heat-pump-rheem'],
    'areas/emergency-ac-barber-mill-clayton.html': ['cl-contactor'],
    'areas/furnace-repair-four-oaks-nc.html': ['ra-burners'],
    'areas/micro-nc.html': ['ra-trane-furnace'],
    'areas/glen-laurel-clayton-nc.html': ['ra-furnace-attic'],
    'areas/knightdale-station-nc.html': ['mo-heat-pump-startup', 'ra-heat-pump-new'],
    'areas/mingo-creek-knightdale-nc.html': ['ra-air-handler-attic'],
    'areas/eagle-rock-nc.html': ['we-condenser-new'],
    'areas/wendell-falls-nc.html': ['we-condenser-new', 'ra-packaged-rheem'],
    'areas/corinth-holders-clayton-nc.html': ['ra-condenser-amana'],
    'areas/archer-lodge-nc.html': ['cl-condenser'],
    'areas/barber-mill-clayton-nc.html': ['cl-a-coil'],
    'areas/buffalo-road-clayton-nc.html': ['cl-capacitor'],
    'areas/covered-bridge-clayton-nc.html': ['cl-zone-damper'],
    'areas/crescent-mills-clayton-nc.html': ['cl-thermostat'],
    'areas/downtown-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/flowers-plantation-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/flowertown-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/neuse-river-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/parks-at-meadowbrook-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/riverwood-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/shotwell-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/veterans-parkway-clayton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/smithfield-outlets-corridor-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/four-oaks-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/kenly-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/middlesex-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/pine-level-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/princeton-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/mini-split-installation-princeton-nc.html': ['ra-air-handler-crawl'] + CLAYTON,
    'areas/sims-nc.html': CLAYTON + NEAR_CLAYTON,
    'areas/cleveland-garner-nc.html': ['ra-packaged-rheem', 'ra-condenser-amana'],
    'areas/garner-station-nc.html': ['ga-contactor'],
    'areas/lake-benson-garner-nc.html': ['ra-packaged-goodman', 'ra-ductwork'],
    'areas/vandora-springs-garner-nc.html': ['ra-ductwork', 'ra-air-handler-crawl'],
    'areas/white-oak-garner-nc.html': ['ra-heat-pump-new'],
    'areas/willow-spring-nc.html': ['fv-condenser', 'ra-air-handler-crawl'],
    'areas/bentwinds-fuquay-varina-nc.html': ['fv-condenser'],
    'areas/south-lakes-fuquay-varina-nc.html': ['fv-heat-pump'],
    'areas/sunset-lake-holly-springs-nc.html': ['hs-air-handler', 'ap-furnace-attic-2'],
    'areas/lillington-nc.html': HARNETT,
    'areas/coats-nc.html': HARNETT,
    'areas/buies-creek-nc.html': HARNETT,
    'areas/granite-falls-rolesville-nc.html': ['ro-contactor'],
    'areas/rolesville-crossing-nc.html': ['wf-coil-cabinet'],
    'areas/heritage-wake-forest-nc.html': ['wf-plenum'],
    'areas/holding-village-wake-forest-nc.html': ['wf-thermostat'],
    'areas/youngsville-nc.html': ['lo-condenser'],
    'areas/sunday-hvac-youngsville-nc.html': ['wf-condenser', 'wf-coil-cabinet'],
    # Service, blog and other pages that still opened with stock pictures (some with alt text
    # that claimed the stock picture was our team). One fitting job photo each.
    'about.html': ['ra-tech-rinse'],
    'contact.html': ['ra-condenser-amana'],
    'reviews.html': ['ra-heat-pump-new'],
    'services.html': ['mo-heat-pump-startup'],
    'blog/index.html': ['ra-condenser-mulch'],
    'blog/5-signs-furnace-needs-repair.html': ['ra-trane-furnace'],
    'blog/ac-running-not-cooling.html': ['ra-condenser-mulch'],
    'blog/choosing-right-hvac-system-nc-summers.html': ['mo-condenser-fence'],
    'blog/ductwork-problems-signs-and-fixes.html': ['ra-ductwork'],
    'blog/emergency-hvac-repair-garner-nc.html': ['cl-contactor'],
    'blog/heat-pump-vs-gas-furnace.html': ['ca-furnace-new'],
    'blog/how-often-change-hvac-air-filter.html': ['ra-blower-dirty'],
    'blog/how-to-choose-hvac-contractor.html': ['mo-tech-gauges'],
    'blog/how-to-reduce-humidity-home-nc-summer.html': ['ra-air-handler-crawl'],
    'blog/hvac-maintenance-plan-pays-for-itself.html': ['ra-coil-cleaning'],
    'blog/hvac-noises-what-they-mean.html': ['cl-a-coil'],
    'blog/hvac-tips-restaurant-owners.html': ['ga-walk-in-fan'],
    'blog/indoor-air-quality-tips-nc.html': ['ra-blower-clean'],
    'blog/mini-split-vs-central-ac.html': ['ca-condenser-ferns'],
    'blog/replace-vs-repair-ac.html': ['lo-condenser'],
    'blog/save-money-energy-bills-hvac-tips.html': ['ra-thermostat'],
    'blog/spring-ac-tune-up-checklist.html': ['ap-coil-cleaning'],
    'blog/walk-in-cooler-maintenance.html': ['cl-walk-in-evap'],
    'blog/what-to-expect-new-hvac-installation.html': ['ca-condenser-new'],
    'blog/when-to-call-emergency-hvac.html': ['cl-capacitor'],
    'blog/why-hvac-maintenance-is-important.html': ['ra-coil-dirty'],
    'services/ac-installation.html': ['ca-condenser-new'],
    'services/ac-repair.html': ['ra-condenser-mulch'],
    'services/after-hours-hvac-repair.html': ['cl-capacitor'],
    'services/commercial-hvac-repair-raleigh-nc.html': ['ra-rooftop-open'],
    'services/commercial-refrigeration-repair-raleigh-nc.html': ['cl-walk-in-evap'],
    'services/commercial-rtu-repair-clayton-nc.html': ['ca-rooftop-storm'],
    'services/commercial-rtu-repair-raleigh-nc.html': ['ra-rooftop-compressors'],
    'services/commercial.html': ['gb-rooftop'],
    'services/ductwork.html': ['ra-ductwork'],
    'services/emergency.html': ['cl-contactor'],
    'services/furnace-installation.html': ['ra-furnace-crawl'],
    'services/heat-pump.html': ['ra-heat-pump-new'],
    'services/heating-repair.html': ['ra-burners'],
    'services/indoor-air-quality.html': ['ra-blower-clean'],
    'services/maintenance.html': ['ra-coil-cleaning'],
    'services/mini-split.html': ['ca-condenser-ferns'],
    'services/open-sundays-no-extra-charge-hvac.html': ['ra-condenser-amana'],
    'services/restaurant-cooler-repair-raleigh-nc.html': ['ga-walk-in-fan'],
    'services/same-day-ac-repair-clayton-nc.html': ['cl-condenser'],
    'services/thermostat.html': ['ra-thermostat'],
    'services/walk-in-cooler-repair-durham-nc.html': ['ga-walk-in-fan'],
    'services/walk-in-cooler-repair-raleigh-nc.html': ['cl-walk-in-evap'],
    'services/walk-in-freezer-repair-durham-nc.html': ['cl-walk-in-top'],
    'services/walk-in-freezer-repair-raleigh-nc.html': ['cl-walk-in-top'],
    'services/weekend-hvac-durham-nc.html': ['du-packaged'],
}

PAGES_TOP_LEVEL = {'about.html', 'contact.html', 'reviews.html', 'services.html', 'service-areas.html'}


def pool_index():
    rows = {r['file']: r for r in csv.DictReader(open(POOL / 'index.csv'))}
    return rows


def photo_meta(key, rows):
    file, what, focus = PHOTOS[key]
    r = rows[file]
    y, m = r['month'].split('-')
    city = r['city']
    alt = f'{what} on a Frost Fire job in {city}, NC ({MONTHS[int(m) - 1]} {y})'
    slug = 'w-' + Path(file).stem
    return {'key': key, 'slug': slug, 'file': file, 'city': city, 'month': r['month'], 'job_type': r['job_type'],
            'alt': alt, 'focus': focus,
            'src': f'/images/hero/{slug}-1200.jpg', 'og': f'{SITE}/images/hero/{slug}-1200.jpg'}


def build_variants(meta):
    from PIL import Image, ImageOps
    need = [OUT / f"{meta['slug']}-{w}.{fmt}" for w in WIDTHS for fmt in ('avif', 'webp')] + [OUT / f"{meta['slug']}-1200.jpg"]
    if all(p.exists() for p in need) or CHECK:
        return
    im = ImageOps.exif_transpose(Image.open(POOL / meta['file'])).convert('RGB')
    w, h = im.size
    if w / h > 4 / 3:  # too wide: trim the sides
        nw = round(h * 4 / 3)
        im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:  # too tall: keep a 4:3 band around the focus point
        nh = round(w * 3 / 4)
        top = min(max(0, round(h * meta['focus'] - nh / 2)), h - nh)
        im = im.crop((0, top, w, top + nh))
    OUT.mkdir(parents=True, exist_ok=True)
    for width in WIDTHS:
        r = im.resize((width, round(width * 3 / 4)), Image.LANCZOS)
        r.save(OUT / f"{meta['slug']}-{width}.avif", 'AVIF', quality=AVIF_Q, speed=4)
        r.save(OUT / f"{meta['slug']}-{width}.webp", 'WEBP', quality=WEBP_Q, method=6)
        if width == 1200:
            r.save(OUT / f"{meta['slug']}-1200.jpg", 'JPEG', quality=JPEG_Q, optimize=True, progressive=True)


SIZES = '(max-width: 700px) 70vw, 100vw'


def srcset(slug, fmt):
    return ', '.join(f'/images/hero/{slug}-{w}.{fmt} {w}w' for w in WIDTHS)


def picture(meta):
    s = meta['slug']
    alt = meta['alt'].replace('&', '&amp;').replace('"', '&quot;')
    return ('<picture style="display:contents"><source style="display:none" type="image/avif" srcset="%s" sizes="%s">'
            '<source style="display:none" type="image/webp" srcset="%s" sizes="%s">'
            '<img src="/images/hero/%s-1200.jpg" alt="%s" width="1200" height="900" loading="eager" fetchpriority="high" '
            'style="width:100%%;height:auto;max-height:420px;object-fit:cover;display:block" decoding="async"></picture>'
            % (srcset(s, 'avif'), SIZES, srcset(s, 'webp'), SIZES, s, alt))


def preload(meta):
    return ('<link rel="preload" as="image" type="image/avif" imagesrcset="%s" imagesizes="%s" fetchpriority="high" data-ff-hero>'
            % (srcset(meta['slug'], 'avif'), SIZES))


STOCK_HERO = r'/images/hero/u-\d+-[0-9a-f]+'
PIC_RE = re.compile(r'<picture style="display:contents">(?:(?!</picture>).)*?' + STOCK_HERO + r'.*?</picture>', re.S)
PRELOAD_RE = re.compile(r'<link rel="preload" as="image"[^>]*' + STOCK_HERO + r'[^>]*data-ff-hero>')
OG_RE = re.compile(r'(<meta (?:property="og:image"|name="twitter:image") content=")https://images\.unsplash\.com/photo-[^"]*(")')
LD_IMAGE_RE = re.compile(r'("image": *")https://images\.unsplash\.com/photo-[^"]*(")')


def is_stock(text: str) -> bool:
    return bool(re.search(STOCK_HERO, text) or OG_RE.search(text) or LD_IMAGE_RE.search(text))


def main():
    rows = pool_index()
    uses: dict[str, int] = {}
    chosen = {}
    for page, prefs in PAGES.items():
        if len(prefs) == 1:
            chosen[page] = prefs[0]
            continue
        best = min(prefs, key=lambda k: (uses.get(k, 0), prefs.index(k)))
        uses[best] = uses.get(best, 0) + 1
        chosen[page] = best
    metas = {k: photo_meta(k, rows) for k in PHOTOS}

    left = []
    for path in sorted(ROOT.rglob('*.html')):
        rel = str(path.relative_to(ROOT))
        if rel.startswith('.') or not is_stock(path.read_text()):
            continue
        if rel not in chosen:
            if rel.split('/')[0] in ('areas', 'service-areas', 'services', 'blog', 'guides') or rel in PAGES_TOP_LEVEL:
                left.append(rel)
            continue
        m = metas[chosen[rel]]
        build_variants(m)
        t = path.read_text()
        t2 = PIC_RE.sub(lambda _: picture(m), t, count=1)
        t2 = PRELOAD_RE.sub(lambda _: preload(m), t2, count=1)
        t2 = OG_RE.sub(lambda x: x.group(1) + m['og'] + x.group(2), t2)
        t2 = LD_IMAGE_RE.sub(lambda x: x.group(1) + m['og'] + x.group(2), t2)
        if is_stock(t2):
            left.append(rel + ' (pattern not matched)')
        elif not CHECK:
            path.write_text(t2)
        print(f'{rel:60s} {m["key"]}')
    # Record what each page really shows (earlier runs may have picked differently).
    by_slug = {m['slug']: k for k, m in metas.items()}
    for page in PAGES:
        f = ROOT / page
        if f.exists():
            found = re.search(r'/images/hero/(w-[a-z0-9-]+?)-1200\.jpg', f.read_text())
            if found and found.group(1) in by_slug:
                chosen[page] = by_slug[found.group(1)]
    if not CHECK:
        MANIFEST.write_text(json.dumps({'note': 'Owner-approved job photos for page heroes; written by scripts/area-hero-photos.py. '
                                        'Read by scripts/real-hero.mjs.',
                                        'photos': list(metas.values()), 'pages': chosen}, indent=1) + '\n')
        for m in metas.values():
            build_variants(m)
    print('uses:', dict(sorted(uses.items(), key=lambda x: -x[1])))
    if left:
        print('NOT DONE:', *left, sep='\n  ')
        sys.exit(1)


if __name__ == '__main__':
    main()
