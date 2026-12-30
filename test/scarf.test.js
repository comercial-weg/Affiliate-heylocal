'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseScarf, createScarf } = require('../server/scarf');

// shaped like the "Rekap Scarf Bloom Week" tab: two title rows, the header on
// row 3, the summary, an empty row, then the per-day tracking table
const ROWS = [
  ['Rekap Scarf Bloom Week — Open Plan Heylocal'],
  ['Otomatis dari Form Pengisian Konten'],
  ['Username', 'Jumlah Video', 'TikTok', 'Shopee', 'Total Views Tercatat', 'Poin Konten', 'Poin Bonus Views', 'Total Poin'],
  ['jimmykatrian7', 44, 0, 44, 520, 1760, 0, 1760],
  ['mengejarangkot02', '45', '0', '45', '567', '1.800', '0', '1.800'],
  ['putrirauzat', 21, 0, 21, 159, 840, 0, 840],
  ['kusty096', 12, 11, 1, 624, 480, 0, 480],
  ['ry.by.rayya', 12, 12, 0, 1227, 500, 0, 500],
  ['@Bubuncantiq', 1, 0, 1, 0, 40, 0, 40],
  ['ezavalentine', 0, 0, 0, 0, 0, 0, 0],
  [],
  ['Tracking per Hari — Timeline Postingan Scarf Bloom Week'],
  ['Username', '25 Des', '26 Des', '27 Des', '28 Des', '29 Des', '30 Des', '31 Des'],
  ['mengejarangkot02', 11, 9, 10, 10, 2, 3, 0]
];

test('scarf: ranks by valid videos, then points; stages at 10 and 20 videos', () => {
  const { top, totals } = parseScarf(ROWS);
  assert.deepEqual(top.map((e) => [e.r, e.u, e.v, e.p, e.s]), [
    [1, 'mengejarangkot02', 45, 1800, 2],
    [2, 'jimmykatrian7', 44, 1760, 2],
    [3, 'putrirauzat', 21, 840, 2],
    [4, 'ry.by.rayya', 12, 500, 1],
    [5, 'kusty096', 12, 480, 1],
    [6, 'bubuncantiq', 1, 40, 0]
  ]);
  // accounts with no valid video are left out; the tracking table is not read
  assert.deepEqual(totals, { creators: 6, videos: 135, stage1: 5, stage2: 3 });
});

test('scarf: a missing header is reported', () => {
  assert.throws(() => parseScarf([['foo', 'bar']]), /Username \/ Jumlah Video/);
});

test('scarf: reads the scarf range from the first source that can, keeps the last good data', async () => {
  let fail = false;
  const asked = [];
  const src = {
    name: 'gsheet',
    async values(range) { asked.push(range); if (fail) throw new Error('down'); return ROWS; }
  };
  const scarf = createScarf([{ name: 'nope' }, src], { cacheSeconds: 0 });
  const a = await scarf.handle();
  assert.equal(a.status, 200);
  assert.equal(a.body.state.top[0].u, 'mengejarangkot02');
  assert.equal(asked[0], "'Rekap Scarf Bloom Week'!A1:H");
  fail = true;
  const b = await scarf.handle();
  assert.equal(b.status, 200);
  assert.equal(b.body.stale, true);
  assert.equal(b.body.state.top.length, 6);
});

test('scarf: no data yet answers 503 with the reason', async () => {
  const scarf = createScarf([{ name: 'gsheet', async values() { throw new Error('Sheet tidak bisa dibaca'); } }], { cacheSeconds: 0 });
  const out = await scarf.handle();
  assert.equal(out.status, 503);
  assert.match(out.body.error, /tidak bisa dibaca/);
});
