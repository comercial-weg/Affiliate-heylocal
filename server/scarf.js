'use strict';

/* Scarf Bloom Week (25-31 Des): a side campaign ranked by the number of valid
   videos. The sheet does the counting in the "Rekap Scarf Bloom Week" tab;
   its summary block (Username, Jumlah Video, TikTok, Shopee, Total Views
   Tercatat, Poin Konten, Poin Bonus Views, Total Poin) is read as is.
   Only username, video count and points leave the server. */

const { toNum, normUser } = require('./aggregate');

const STAGES = [{ n: 1, min: 10 }, { n: 2, min: 20 }];
const DEFAULT_RANGE = "'Rekap Scarf Bloom Week'!A1:H";

function stageOf(videos) {
  return videos >= 20 ? 2 : videos >= 10 ? 1 : 0;
}

/* rows: raw values of the summary block. The header row is found by its
   "Username" and "Jumlah Video" cells; the block ends at the first empty
   username (the per-day tracking table below it is not read). */
function parseScarf(rows) {
  const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
  let h = -1, col = null;
  for (let i = 0; i < rows.length && h < 0; i++) {
    const r = (rows[i] || []).map(norm);
    const u = r.indexOf('username'), v = r.findIndex((c) => /^jumlah video/.test(c));
    if (u >= 0 && v >= 0) {
      h = i;
      col = { u, v, p: r.findIndex((c) => /^total poin/.test(c)) };
    }
  }
  if (h < 0) throw new Error('Kolom Username / Jumlah Video tidak ditemukan di tab Rekap Scarf Bloom Week');

  const by = new Map();
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const u = normUser(r[col.u]);
    if (!u) break;
    const e = by.get(u) || { u, v: 0, p: 0 };
    e.v += toNum(r[col.v]);
    if (col.p >= 0) e.p += toNum(r[col.p]);
    by.set(u, e);
  }
  const top = [...by.values()].filter((e) => e.v > 0)
    .sort((a, b) => b.v - a.v || b.p - a.p || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  top.forEach((e, i) => { e.r = i + 1; e.s = stageOf(e.v); });
  return {
    top,
    totals: {
      creators: top.length,
      videos: top.reduce((n, e) => n + e.v, 0),
      stage1: top.filter((e) => e.s >= 1).length,
      stage2: top.filter((e) => e.s >= 2).length
    }
  };
}

/* /api/scarf: reads the recap on request, at most once per cacheSeconds, and
   keeps the last good result when a read fails. Uses the first source that
   can read another range (the service account; or the sheet link when it is
   a normal shared link, not a single-tab "Publish to web" CSV). */
function createScarf(sources, opts) {
  const o = opts || {};
  const range = o.range || DEFAULT_RANGE;
  const cacheSeconds = o.cacheSeconds == null ? 30 : o.cacheSeconds;
  const readers = sources.filter((s) => typeof s.values === 'function');
  let state = null, error = null, fetchedAt = 0, running = null;

  async function refresh() {
    if (running) return running;
    running = (async () => {
      let lastErr = null;
      for (const s of readers) {
        try {
          const parsed = parseScarf(await s.values(range));
          state = Object.assign({ updatedAt: new Date().toISOString(), source: s.name }, parsed);
          error = null;
          return;
        } catch (e) { lastErr = e; }
      }
      error = lastErr ? lastErr.message : 'Tidak ada sumber data yang bisa membaca tab Rekap Scarf Bloom Week';
      console.error('[scarf] ' + error);
    })().finally(() => { fetchedAt = Date.now(); running = null; });
    return running;
  }

  async function handle() {
    if (Date.now() - fetchedAt >= cacheSeconds * 1000) await refresh();
    return {
      status: state ? 200 : 503,
      body: { state, error, stale: !!(state && error) },
      cacheSeconds: state ? cacheSeconds : 0
    };
  }

  return { handle, refresh };
}

module.exports = { parseScarf, createScarf, stageOf, STAGES, DEFAULT_RANGE };
