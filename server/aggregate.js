'use strict';

/* Shared parsing + aggregation. Every source turns the "Rekap Point" detail
   (one row per content: Username, Platform, Status, Total Poin, ...) into the
   same record shape {user, status, points, base, bonus, line}, and records are
   merged here per username, so one creator who posts on TikTok and Shopee is
   one account on the board. */

const STORE_TOP = 1500;

// Prize tiers from the brief: the highest tier reached counts, no quota.
const TIERS = [
  { n: 3, min: 1500 },
  { n: 2, min: 2000 },
  { n: 1, min: 3000 }
];

function tierOf(points) {
  let t = 0;
  TIERS.forEach((x) => { if (points >= x.min) t = x.n; });
  return t;
}

function toNum(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? Math.round(s) : NaN;
  s = String(s == null ? '' : s).trim();
  if (!s) return NaN;
  s = s.replace(/\s/g, '');
  // drop a trailing decimal part (",50" / ".00"), keep thousand separators for stripping
  const m = s.match(/^(.*?)[.,](\d{1,2})$/);
  if (m && /^[\d.,]*\d$/.test(m[1])) s = m[1];
  s = s.replace(/[^\d-]/g, '');
  return s ? parseInt(s, 10) : NaN;
}

/* "@Futricafufu ", "futricafufu" and "FUTRICAFUFU" are one account. */
function normUser(s) {
  return String(s == null ? '' : s).trim().replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
}

function parseCSV(text) {
  const rows = [];
  let row = [], f = '', q = false;
  text = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (q) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text.charAt(i + 1) === '\n') i++;
      row.push(f); f = ''; rows.push(row); row = [];
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

/* Rows (header first) -> records. Columns are found by header name, so the
   range may start at column I of "Rekap Point" or anywhere else. Without a
   recognisable header, the Rekap Point detail order (I..U) is assumed:
   Baris Form, Username, Platform, Tanggal, Link, Views, Akun Terdaftar,
   Cek Manual, Status, Momen Boost, Poin Konten, Poin Bonus Views, Total Poin. */
const DEFAULT_IDX = { u: 1, p: 2, s: 8, base: 10, bonus: 11, total: 12 };

const HEADERS = {
  u: /^(username|user\s*name|nama akun)$/,
  p: /^platform/,
  s: /^status$/,
  total: /^total\s*poin/,
  bonus: /bonus/,
  base: /^poin\s*konten/
};

/* The whole Rekap Point tab has two blocks side by side: the per-account
   summary (A:G, also "Username" ... "Total Point") and the per-content detail
   (I:U, with "Status"). When a Status column is present, the detail block is
   the one around it: the Username/Platform just left of Status and the point
   columns just right of it. */
function headerIndex(row) {
  const hits = {};
  Object.keys(HEADERS).forEach((k) => { hits[k] = []; });
  (row || []).forEach((h, i) => {
    h = String(h == null ? '' : h).trim().toLowerCase();
    if (!h) return;
    for (const k of Object.keys(HEADERS)) if (HEADERS[k].test(h)) { hits[k].push(i); break; }
  });
  const m = {};
  const s = hits.s[0];
  if (s != null) {
    m.s = s;
    const before = (a) => a.filter((i) => i < s).pop();
    const after = (a) => a.find((i) => i > s);
    m.u = before(hits.u); m.p = before(hits.p);
    m.total = after(hits.total); m.bonus = after(hits.bonus); m.base = after(hits.base);
  } else {
    ['u', 'p', 'total', 'bonus', 'base'].forEach((k) => { m[k] = hits[k][0]; });
  }
  Object.keys(m).forEach((k) => { if (m[k] == null) delete m[k]; });
  return m.u != null && (m.total != null || m.base != null) ? m : null;
}

function rowsToRecords(rows) {
  rows = (rows || []).filter((r) => r && r.some((x) => String(x == null ? '' : x).trim() !== ''));
  if (!rows.length) return [];
  let idx = DEFAULT_IDX, start = 0;
  // the header may sit a few rows down (titles above it); look at the first 5 rows
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const h = headerIndex(rows[i]);
    if (h) { idx = h; start = i + 1; break; }
  }
  const at = (c, k) => (idx[k] != null ? c[idx[k]] : undefined);
  const out = [];
  for (let i = start; i < rows.length; i++) {
    const c = rows[i];
    const base = toNum(at(c, 'base')), bonus = toNum(at(c, 'bonus'));
    let total = toNum(at(c, 'total'));
    if (!(total >= 0)) total = (base > 0 ? base : 0) + (bonus > 0 ? bonus : 0);
    out.push({
      user: at(c, 'u'),
      platform: at(c, 'p'),
      status: at(c, 's'),
      points: total,
      base: base > 0 ? base : 0,
      bonus: bonus > 0 ? bonus : 0,
      line: i + 1
    });
  }
  return out;
}

/* records -> per-username totals. Only rows whose Status is "Valid" count
   (a sheet without a Status column counts every row). Returns the merged map
   plus counts for the #cek diagnostics. */
function aggregate(records, map) {
  map = map || new Map();
  const stat = { rows: records.length, valid: 0, skipped: [], invalid: 0 };
  records.forEach((r, i) => {
    const u = normUser(r.user);
    if (!u) return; // empty template row: not a content
    if (r.status != null && String(r.status).trim() !== '' && !/^valid$/i.test(String(r.status).trim())) { stat.invalid++; return; }
    if (r.status != null && String(r.status).trim() === '') { stat.skipped.push(r.line != null ? r.line : i + 1); return; }
    if (!(r.points >= 0)) { stat.skipped.push(r.line != null ? r.line : i + 1); return; }
    let e = map.get(u);
    if (!e) { e = { u, t: 0, v: 0, b: 0, tt: 0, sh: 0 }; map.set(u, e); }
    e.t += 1; e.v += r.points; e.b += r.bonus || 0;
    if (/shopee/i.test(String(r.platform || ''))) e.sh += 1; else if (/tik/i.test(String(r.platform || ''))) e.tt += 1;
    stat.valid++;
  });
  return { map, stat };
}

/* Ranking: most points first; equal points share a rank (1, 2, 2, 4), ordered
   by content count and then name so the order does not flip between polls. */
function buildState(map, extra) {
  const list = Array.from(map.values()).sort((a, b) => b.v - a.v || b.t - a.t || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  let points = 0, contents = 0;
  const tiers = { 1: 0, 2: 0, 3: 0 };
  list.forEach((e, i) => {
    points += e.v; contents += e.t;
    e.r = i && list[i - 1].v === e.v ? list[i - 1].r : i + 1;
    const t = tierOf(e.v); if (t) tiers[t]++;
  });
  return Object.assign({
    updatedAt: new Date().toISOString(),
    totals: { points, contents, creators: list.length, tiers },
    top: list.slice(0, STORE_TOP).map((e) => ({ r: e.r, u: e.u, t: e.t, v: e.v, b: e.b, tt: e.tt, sh: e.sh }))
  }, extra || {});
}

module.exports = { TIERS, tierOf, toNum, normUser, parseCSV, rowsToRecords, aggregate, buildState, STORE_TOP };
