/**
 * Real Frost Fire job photos for generated pages (no stock).
 *
 * Reads scripts/hero-photos.json (written by scripts/area-hero-photos.py from the owner-approved
 * photo pool). Every page generator takes its top photo from here, so a regenerated page can't
 * bring back the dead Unsplash pictures or alt text that described a photo we didn't take.
 *
 *   import { realHero, heroPicture, assertNotStock } from './real-hero.mjs';
 *   const hero = realHero({ key: page.hero_photo, page: 'areas/kenly-nc.html', city: 'Kenly' });
 *   html += heroPicture(hero);           // <picture> with AVIF/WebP/JPEG, real alt text
 *   meta og:image = hero.og              // absolute URL
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, 'hero-photos.json'), 'utf8'));
const BY_KEY = Object.fromEntries(MANIFEST.photos.map((p) => [p.key, p]));
const DEFAULT_KEY = 'ra-condenser-mulch';
const WIDTHS = [480, 720, 960, 1200];
const SIZES = '(max-width: 700px) 70vw, 100vw';

/** Throws if a stock (Unsplash) picture is about to be published. */
export function assertNotStock(url, where = '') {
  if (url && /images\.unsplash\.com|\/images\/hero\/u-\d/.test(String(url))) {
    throw new Error(
      `Stock photo refused${where ? ` on ${where}` : ''}: ${url}. Use a real job photo (hero_photo key from scripts/hero-photos.json).`,
    );
  }
}

/**
 * Pick a real photo. Order: explicit key, the photo that page already uses, a photo taken in
 * that city (matching the service if given), then the default.
 */
export function realHero({ key, page, city, service } = {}) {
  if (key) {
    if (!BY_KEY[key]) throw new Error(`Unknown hero_photo "${key}" (see scripts/hero-photos.json)`);
    return BY_KEY[key];
  }
  if (page && MANIFEST.pages[page]) return BY_KEY[MANIFEST.pages[page]];
  const inCity = city ? MANIFEST.photos.filter((p) => p.city.toLowerCase() === String(city).toLowerCase()) : [];
  if (inCity.length) {
    const svc = service ? inCity.find((p) => p.key.includes(service)) : null;
    return svc || inCity[0];
  }
  return BY_KEY[DEFAULT_KEY];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const srcset = (slug, fmt) => WIDTHS.map((w) => `/images/hero/${slug}-${w}.${fmt} ${w}w`).join(', ');

/** Same markup as scripts/area-hero-photos.py writes. */
export function heroPicture(photo) {
  const s = photo.slug;
  return (
    `<picture style="display:contents"><source style="display:none" type="image/avif" srcset="${srcset(s, 'avif')}" sizes="${SIZES}">` +
    `<source style="display:none" type="image/webp" srcset="${srcset(s, 'webp')}" sizes="${SIZES}">` +
    `<img src="/images/hero/${s}-1200.jpg" alt="${esc(photo.alt)}" width="1200" height="900" loading="eager" fetchpriority="high" ` +
    `style="width:100%;height:auto;max-height:420px;object-fit:cover;display:block" decoding="async"></picture>`
  );
}

export function heroPreload(photo) {
  return `<link rel="preload" as="image" type="image/avif" imagesrcset="${srcset(photo.slug, 'avif')}" imagesizes="${SIZES}" fetchpriority="high" data-ff-hero>`;
}
