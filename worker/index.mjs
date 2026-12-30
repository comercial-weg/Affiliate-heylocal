/* Cloudflare Worker: serves /api/state, /api/scarf and /healthz. The page itself (public/)
   is served by Workers static assets before this code runs, so only the API
   paths reach here. The logic is the same server/api.js used on Node/Vercel.

   Secrets / variables (Settings > Variables and Secrets, or wrangler):
   SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON (secret), SHEET_RANGE,
   CACHE_SECONDS, DATA_SOURCES, SHEET_URL, SCARF_RANGE. */

import apiModule from '../server/api.js';

const { createApi } = apiModule;
// per API path: a fresh copy (CACHE_SECONDS) and the last good answer, the fallback
// for a cold isolate when the Sheet fails
const KEYS = {
  '/api/state': { fresh: 'https://leaderboard.cache/api/state', last: 'https://leaderboard.cache/last-good' },
  '/api/scarf': { fresh: 'https://leaderboard.cache/api/scarf', last: 'https://leaderboard.cache/scarf-last-good' }
};
const LAST_GOOD_SECONDS = 7 * 86400;

let api = null;

function json(body, status, cacheSeconds) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(cacheSeconds ? { 'X-Cache-Seconds': String(cacheSeconds) } : {})
    }
  });
}

// the Cache API is per data centre and does nothing on some setups (e.g. previews):
// every use is best effort, the in-memory collector still limits Sheet reads
function cacheOf() {
  try { return typeof caches !== 'undefined' && caches.default ? caches.default : null; } catch (e) { return null; }
}
async function cacheGet(key) {
  const c = cacheOf();
  if (!c) return null;
  try { return await c.match(key); } catch (e) { return null; }
}
function cachePut(ctx, key, body, seconds) {
  const c = cacheOf();
  if (!c) return;
  const res = new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + seconds } });
  ctx.waitUntil(c.put(key, res).catch(() => {}));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const health = url.pathname === '/healthz';
    const keys = KEYS[url.pathname];
    if (!keys && !health) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    if (!health) {
      const hit = await cacheGet(keys.fresh);
      if (hit) return json(JSON.parse(await hit.text()), 200);
    }

    api = api || createApi(env);
    const out = await api.handle(health ? '/healthz' : url.pathname);

    if (!health && out.body) {
      if (out.status === 200 && out.body.state) {
        const body = JSON.stringify(out.body);
        cachePut(ctx, keys.fresh, body, out.cacheSeconds || 30);
        cachePut(ctx, keys.last, body, LAST_GOOD_SECONDS);
      } else if (out.status === 200 || url.pathname === '/api/scarf') {
        // this isolate could not read the Sheet yet: answer with the last good ranking if there is one
        const last = await cacheGet(keys.last);
        if (last) {
          const snap = JSON.parse(await last.text());
          if (out.body.sources) snap.sources = Object.assign({}, snap.sources, out.body.sources);
          return json(snap, 200);
        }
      }
    }
    return json(out.body, out.status);
  }
};
