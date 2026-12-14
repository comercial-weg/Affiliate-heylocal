'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCollector } = require('../server/collector');
const { createApi } = require('../server/api');

const rec = (user, points, platform) => ({ user, platform: platform || 'TikTok', status: 'Valid', points, base: points, bonus: 0, line: 2 });

test('collector keeps the last good data when the sheet fails', async () => {
  let fail = false;
  const src = { name: 'gsheet', fetch: async () => { if (fail) throw new Error('down'); return [rec('a', 15), rec('A', 10, 'Shopee'), rec('b', 10)]; }, close: async () => {} };
  const c = createCollector([src], { pollMs: 60000 });
  await c.refresh();
  let s = c.snapshot();
  assert.deepEqual(s.state.top.map((x) => [x.u, x.v, x.t]), [['a', 25, 2], ['b', 10, 1]]);
  fail = true;
  await c.refresh();
  s = c.snapshot();
  assert.equal(s.sources.gsheet.ok, false);
  assert.equal(s.sources.gsheet.stale, true);
  assert.equal(s.state.top[0].v, 25, 'board keeps the last ranking');
});

test('collector uses only the first source with data, never both', async () => {
  const a = { name: 'gsheet', fetch: async () => [rec('a', 15)], close: async () => {} };
  const b = { name: 'sheet', fetch: async () => [rec('a', 15)], close: async () => {} };
  const c = createCollector([a, b], { pollMs: 60000 });
  await c.refresh();
  const s = c.snapshot();
  assert.equal(s.state.top[0].v, 15);
  assert.equal(s.sources.gsheet.used, true);
  assert.equal(s.sources.sheet.used, false);
});

test('collector state is null until a source has ever loaded', async () => {
  const c = createCollector([{ name: 'gsheet', fetch: async () => { throw new Error('x'); }, close: async () => {} }], { pollMs: 60000 });
  await c.refresh();
  assert.equal(c.snapshot().state, null);
});

test('api without any source explains which variables are missing, never their values', async () => {
  const api = createApi({ SHEET_RANGE: "'Rekap Point'!I3:U" });
  const out = await api.handle('/api/state');
  assert.equal(out.status, 500);
  assert.match(out.body.error, /SPREADSHEET_ID/);
  assert.equal(out.body.env.SHEET_RANGE, 'terisi');
  assert.equal(out.body.env.SPREADSHEET_ID, 'kosong');
});

test('vercel function: CDN caches the ranking, browsers do not', async () => {
  const csv = 'Baris Form,Username,Platform,Tanggal,Link,Views,Akun,Cek,Status,Boost,Poin Konten,Poin Bonus Views,Total Poin\n2,futricafufu,TikTok,,x,,,,Valid,,15,0,15\n';
  const realFetch = global.fetch;
  global.fetch = async () => new Response(csv, { status: 200 });
  process.env.DATA_SOURCES = 'sheet';
  process.env.SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv';
  try {
    const handler = require('../api/state');
    const headers = {};
    const res = { statusCode: 0, setHeader: (k, v) => { headers[k] = v; }, end: (b) => { res.body = b; } };
    await handler({ url: '/api/state' }, res);
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.state.top[0].u, 'futricafufu');
    assert.equal(headers['Cache-Control'], 'no-store');
    assert.match(headers['Vercel-CDN-Cache-Control'], /max-age=30, stale-while-revalidate/);
    const h = { statusCode: 0, setHeader: () => {}, end: (b) => { h.body = b; } };
    await handler({ url: '/api/state?health=1' }, h);
    assert.equal(h.statusCode, 200);
    assert.equal(JSON.parse(h.body).ok, true);
  } finally {
    global.fetch = realFetch;
    delete process.env.DATA_SOURCES; delete process.env.SHEET_URL;
  }
});
