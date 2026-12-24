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
    if (/^\/about-us\/?$/i.test(url.pathname)) return Response.redirect(new URL("/about", url).toString(), 301);
    // Retired pages (place doesn't exist) -> their hub.
    const RETIRED = { "/areas/parks-at-meadowbrook-clayton-nc": "/service-areas/clayton-nc" };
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
    const res = await env.ASSETS.fetch(request);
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
