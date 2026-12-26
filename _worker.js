// Proxy chat widget requests to the actual backend API (FastAPI on Fly.io).
// NOTE: aios.getforgeflow.com is a frontend host and will 405 on POST.
const UPSTREAM_BASE = "https://get-forge-flow-api.fly.dev";
const CHAT_MESSAGE_UPSTREAM = `${UPSTREAM_BASE}/api/v1/website-chat/message`;
const CHAT_HISTORY_UPSTREAM = `${UPSTREAM_BASE}/api/v1/website-chat/history`;
const CHAT_STREAM_UPSTREAM = `${UPSTREAM_BASE}/api/v1/website-chat/stream`;
const WEBSITE_SESSION_UPSTREAM = `${UPSTREAM_BASE}/api/v1/public/website/session`;
const WEBSITE_EVENT_UPSTREAM = `${UPSTREAM_BASE}/api/v1/public/website/event`;
const WEBSITE_LEAD_UPSTREAM = `${UPSTREAM_BASE}/api/v1/public/website/lead`;
const WEBSITE_REVIEWS_UPSTREAM = `${UPSTREAM_BASE}/api/v1/public/website/reviews`;
const WEBSITE_WORK_PHOTOS_UPSTREAM = `${UPSTREAM_BASE}/api/v1/public/website/work-photos`;

function corsHeaders(methods) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

async function handleChatProxy(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders("POST, OPTIONS"),
    });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ detail: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstream = await fetch(CHAT_MESSAGE_UPSTREAM, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: await request.text(),
  });

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function handleChatHistoryProxy(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders("GET, OPTIONS"),
    });
  }

  if (request.method !== "GET") {
    return new Response(JSON.stringify({ detail: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(request.url);
  const upstreamUrl = new URL(CHAT_HISTORY_UPSTREAM);
  upstreamUrl.search = url.search; // forward session_id, website, limit

  const upstream = await fetch(upstreamUrl.toString(), {
    method: "GET",
    headers: {
      "Accept": "application/json",
    },
  });

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function handleChatStreamProxy(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders("GET, OPTIONS"),
    });
  }

  if (request.method !== "GET") {
    return new Response(JSON.stringify({ detail: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(request.url);
  const upstreamUrl = new URL(CHAT_STREAM_UPSTREAM);
  upstreamUrl.search = url.search; // session_id, website

  const upstream = await fetch(upstreamUrl.toString(), {
    method: "GET",
    headers: {
      Accept: "text/event-stream",
    },
  });

  // Stream through without buffering so SSE heartbeats reach the browser.
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function handleWebsiteGrowthProxy(request, upstreamUrl, allowedMethod) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(`${allowedMethod}, OPTIONS`),
    });
  }

  if (request.method !== allowedMethod) {
    return new Response(JSON.stringify({ detail: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstream = await fetch(upstreamUrl, {
    method: allowedMethod,
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: allowedMethod === "POST" ? await request.text() : undefined,
  });

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function handleWebsiteReviewsProxy(request, upstreamBase = WEBSITE_REVIEWS_UPSTREAM) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders("GET, OPTIONS"),
    });
  }

  if (request.method !== "GET") {
    return new Response(JSON.stringify({ detail: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(request.url);
  const upstreamUrl = new URL(upstreamBase);
  upstreamUrl.search = url.search;

  const upstream = await fetch(upstreamUrl.toString(), {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": "application/json",
      // Reviews change infrequently; cache at the edge for a short window.
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// ChatGPT ads / short links → Google Business Profile listing (not the website).
const GMB_LISTING_URL = "https://share.google/tHEvSN05pkMKBOxyx";

const BLOCKED_PATH = /^\/(scripts|seo-pages)\/|\.(md|mjs|py)$|^\/_worker\.js$/i;

// Sent with every page: always use a secure connection, don't let other sites frame us, no plug-ins.
const SAFETY = {
  "Strict-Transport-Security": "max-age=31536000",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=(self), payment=()",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests",
};

export default {
  async fetch(request, env) {
    const res = await route(request, env);
    if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SAFETY)) out.headers.set(k, v);
    return out;
  },
};

const esc = (v) => String(v || "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Put the job photos in the page itself, so search and AI tools that don't run scripts see them. js/work-photos.js redraws the same photos with filters.
 *  If the photo service is slow or down, the page goes out as it is and the script loads them as before. */
async function withWorkPhotos(res) {
  let photos = [];
  try {
    const r = await fetch(`${WEBSITE_WORK_PHOTOS_UPSTREAM}?limit=500`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(1500), cf: { cacheTtl: 600, cacheEverything: true } });
    if (r.ok) photos = (await r.json()).photos || [];
  } catch { /* as before */ }
  photos = photos.filter((p) => /^https:\/\//.test(p.src || "")).slice(0, 60);
  if (!photos.length) return res;
  const css = ".ffw-filters-space{min-height:44px;margin:0 0 14px}.ffw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}.ffw-grid figure{margin:0}.ffw-grid figure img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:12px}.ffw-grid figcaption{font-size:.85rem;padding-top:6px}";
  const html = `<style>${css}</style><div class="ffw-filters-space"></div><p class="ffw-sub">${photos.length} photo${photos.length === 1 ? "" : "s"} from real Frost Fire jobs</p><div class="ffw-grid">` +
    photos.map((p) => `<figure><img src="${esc(p.thumb || p.src)}" alt="${esc(p.alt)}" width="600" height="450" loading="lazy" decoding="async"><figcaption>${esc(p.caption)}</figcaption></figure>`).join("") + "</div>";
  return new HTMLRewriter().on("#ff-work-gallery", { element(e) { e.setInnerContent(html, { html: true }); } }).transform(res);
}

async function route(request, env) {
    const url = new URL(request.url);
    // One canonical host: www -> apex (SEO: duplicate site on www).
    if (url.hostname === "www.frostfirehvacr.com") {
      url.hostname = "frostfirehvacr.com";
      return Response.redirect(url.toString(), 301);
    }
    // Build tooling and notes are in the repo root; never serve them.
    if (BLOCKED_PATH.test(url.pathname)) {
      const page = await env.ASSETS.fetch(new Request(new URL("/404", url), request));
      return new Response(page.body, { status: 404, headers: page.headers });
    }
    // Addresses from the old website that people and other sites still open.
    const OLD = { "/about-us": "/about", "/contact-us": "/contact", "/commercial-hvac": "/commercial", "/residential-hvac": "/services", "/hvac-repair": "/services", "/hvac-installation": "/services/furnace-installation", "/ductwork": "/services/ductwork", "/walk-in-cooler-freezer": "/services/walk-in-cooler-repair-raleigh-nc", "/faqs": "/guides", "/mini-split-vs-central-ac": "/blog/mini-split-vs-central-ac", "/plantation-pointe-clayton-nc": "/areas/plantation-pointe-clayton-nc", "/team": "/about" };
    const oldTo = OLD[url.pathname.toLowerCase().replace(/(\.html|\/)$/, "")];
    if (oldTo) return Response.redirect(new URL(oldTo + url.search, url).toString(), 301);
    // Pages folded into another page (Jax 12/25), and one place that doesn't exist -> the page that answers now.
    const RETIRED = {
      "/areas/parks-at-meadowbrook-clayton-nc": "/service-areas/clayton-nc",
      "/services/heat-pump-repair-clayton-nc": "/service-areas/clayton-nc",
      "/services/emergency-ac-repair-clayton-nc": "/service-areas/clayton-nc",
      "/services/same-day-ac-repair-clayton-nc": "/service-areas/clayton-nc",
      "/areas/emergency-ac-barber-mill-clayton": "/service-areas/clayton-nc",
      "/areas/heat-pump-repair-flowers-plantation-clayton": "/service-areas/clayton-nc",
      "/areas/glen-laurel-clayton-nc": "/service-areas/clayton-nc",
      "/areas/riverwood-clayton-nc": "/service-areas/clayton-nc",
      "/areas/covered-bridge-clayton-nc": "/service-areas/clayton-nc",
      "/areas/downtown-clayton-nc": "/service-areas/clayton-nc",
      "/areas/veterans-parkway-clayton-nc": "/service-areas/clayton-nc",
      "/areas/corinth-holders-clayton-nc": "/service-areas/clayton-nc",
      "/areas/buffalo-road-clayton-nc": "/service-areas/clayton-nc",
      "/services/sunday-ac-repair-raleigh-nc": "/services/emergency",
      "/services/open-sundays-no-extra-charge-hvac": "/services/emergency",
      "/services/after-hours-hvac-repair": "/services/emergency",
      "/blog/emergency-hvac-repair-garner-nc": "/services/emergency",
      "/blog/ac-running-not-cooling": "/guides/ac-running-not-cooling",
      "/blog/things-to-check-when-ac-not-working": "/guides/ac-running-not-cooling",
      "/blog/heat-pump-icing-up-what-to-do": "/guides/heat-pump-frozen-outdoor-unit",
      "/blog/why-hvac-maintenance-is-important": "/blog/hvac-maintenance-plan-pays-for-itself",
      "/areas/crescent-mills-clayton-nc": "/service-areas/wilsons-mills-nc",
      "/areas/white-oak-garner-nc": "/service-areas/garner-nc",
      "/areas/vandora-springs-garner-nc": "/service-areas/garner-nc",
      "/areas/lake-benson-garner-nc": "/service-areas/garner-nc",
      "/areas/garner-station-nc": "/service-areas/garner-nc",
      "/areas/wendell-falls-nc": "/service-areas/wendell-nc",
      "/areas/knightdale-station-nc": "/service-areas/knightdale-nc",
      "/areas/mingo-creek-knightdale-nc": "/service-areas/knightdale-nc",
      "/areas/granite-falls-rolesville-nc": "/service-areas/rolesville-nc",
      "/areas/rolesville-crossing-nc": "/service-areas/rolesville-nc",
      "/areas/south-lakes-fuquay-varina-nc": "/service-areas/fuquay-varina-nc",
      "/areas/bentwinds-fuquay-varina-nc": "/service-areas/fuquay-varina-nc",
      "/areas/sunset-lake-holly-springs-nc": "/service-areas/holly-springs-nc",
    };
    const retiredTo = RETIRED[url.pathname.replace(/(\.html|\/)$/, "")];
    if (retiredTo) return Response.redirect(new URL(retiredTo, url).toString(), 301);
    if (url.pathname === "/gmb" || url.pathname === "/gmb/") {
      return Response.redirect(GMB_LISTING_URL, 302);
    }
    if (url.pathname === "/api/v1/website-chat/message") {
      return handleChatProxy(request);
    }
    if (url.pathname === "/api/v1/website-chat/history") {
      return handleChatHistoryProxy(request);
    }
    if (url.pathname === "/api/v1/website-chat/stream") {
      return handleChatStreamProxy(request);
    }
    if (url.pathname === "/api/v1/public/website/session") {
      return handleWebsiteGrowthProxy(request, WEBSITE_SESSION_UPSTREAM, "POST");
    }
    if (url.pathname === "/api/v1/public/website/event") {
      return handleWebsiteGrowthProxy(request, WEBSITE_EVENT_UPSTREAM, "POST");
    }
    if (url.pathname === "/api/v1/public/website/lead") {
      return handleWebsiteGrowthProxy(request, WEBSITE_LEAD_UPSTREAM, "POST");
    }
    if (url.pathname === "/api/v1/public/website/reviews") {
      return handleWebsiteReviewsProxy(request);
    }
    if (url.pathname === "/api/v1/public/website/work-photos") {
      return handleWebsiteReviewsProxy(request, WEBSITE_WORK_PHOTOS_UPSTREAM);
    }
    let res = await env.ASSETS.fetch(request);
    if (/^\/our-work\/?$/.test(url.pathname) && res.ok && request.method === "GET") res = await withWorkPhotos(res);
    // pages.dev serves a duplicate of the site; keep it out of search even if
    // the _headers noindex rule is not applied to responses that pass through
    // this Worker. Only *.pages.dev hosts; frostfirehvacr.com is untouched.
    if (url.hostname.endsWith(".pages.dev")) {
      const out = new Response(res.body, res);
      out.headers.set("X-Robots-Tag", "noindex");
      return out;
    }
    return res;
}
