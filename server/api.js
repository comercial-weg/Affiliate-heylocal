'use strict';

/* /api/state, /api/scarf and /healthz for serverless hosting (Vercel), where there is no
   long-lived process to poll on a timer: the sheet is read on request, at most
   once per cacheSeconds per warm instance. The response is also cached on the
   CDN for cacheSeconds, so many TVs and phones polling at once still mean one
   read. A warm instance keeps its collector, so a failing read falls back to
   the last data it had. */

const { createCollector } = require('./collector');
const { loadConfig, createSources } = require('./config');
const { createScarf } = require('./scarf');

function createApi(env, deps) {
  const settings = loadConfig(env);
  const skipped = []; // why each source was skipped, shown when nothing is configured
  const sources = createSources(settings, (m) => { skipped.push(m); console.warn(m); }, deps);
  const collector = sources.length ? createCollector(sources, { pollMs: settings.pollMs }) : null;
  const cacheSeconds = Math.max(0, parseInt(env.CACHE_SECONDS || '30', 10));
  const scarf = sources.length ? createScarf(sources, { range: env.SCARF_RANGE, cacheSeconds }) : null;
  let lastRefresh = 0;

  async function handle(pathname) {
    if (!collector) {
      return {
        status: 500,
        body: {
          error: 'Tidak ada sumber data. Isi SPREADSHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON (atau SHEET_URL) di environment variables, lalu deploy ulang.',
          skipped,
          // names only, never values: which variables this deploy actually received
          env: Object.fromEntries(['DATA_SOURCES', 'SPREADSHEET_ID', 'SHEET_RANGE', 'GOOGLE_SERVICE_ACCOUNT_JSON',
            'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'SHEET_URL'].map((k) => [k, env[k] ? 'terisi' : 'kosong'])),
          dataSources: settings.sources
        }
      };
    }
    if (pathname === '/api/scarf') return scarf.handle();
    if (Date.now() - lastRefresh >= cacheSeconds * 1000) {
      await collector.refresh();
      lastRefresh = Date.now();
    }
    const snap = collector.snapshot();
    if (pathname === '/healthz') {
      const ok = Object.values(snap.sources).some((s) => s.ok);
      return { status: ok ? 200 : 503, body: { ok, sources: snap.sources } };
    }
    // only cache on the CDN once there is something worth showing
    return { status: 200, body: snap, cacheSeconds: snap.state ? cacheSeconds : 0 };
  }

  return { handle };
}

module.exports = { createApi };
