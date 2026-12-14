'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toNum, normUser, parseCSV, rowsToRecords, aggregate, buildState, tierOf } = require('../server/aggregate');

// header + rows in the Rekap Point detail layout (columns I..U)
const HEAD = ['Baris Form', 'Username', 'Platform', 'Tanggal Upload', 'Link Konten', 'Views', 'Akun Terdaftar',
  'Cek Manual', 'Status', 'Momen Boost', 'Poin Konten', 'Poin Bonus Views', 'Total Poin'];
const row = (u, p, status, base, bonus, total) => ['2', u, p, '10/12/2026', 'https://x', '', 'TRUE', '', status, '', base, bonus, total];

test('toNum reads sheet numbers in every format', () => {
  assert.equal(toNum(15), 15);
  assert.equal(toNum('1.500'), 1500);
  assert.equal(toNum('1,500'), 1500);
  assert.equal(toNum('1.500,00'), 1500);
  assert.equal(toNum(''), NaN);
  assert.equal(toNum(null), NaN);
});

test('normUser merges spelling variants of one account', () => {
  assert.equal(normUser(' @Futricafufu '), 'futricafufu');
  assert.equal(normUser('KULO cundamani'), 'kulocundamani');
  assert.equal(normUser(''), '');
});

test('parseCSV handles quotes, commas and CRLF', () => {
  assert.deepEqual(parseCSV('a,"b,c","d ""e"""\r\n1,2,3'), [['a', 'b,c', 'd "e"'], ['1', '2', '3']]);
});

test('one account: TikTok and Shopee points are summed, only Valid rows count', () => {
  const recs = rowsToRecords([
    HEAD,
    row('Futricafufu', 'TikTok', 'Valid', 15, 0, 15),
    row('futricafufu', 'Shopee', 'Valid', 10, 2, 12),
    row('futricafufu', 'TikTok', 'Tidak Valid', 15, 0, 15),
    row('bubuncantiq', 'TikTok', 'Valid', 15, 0, ''), // empty total: base + bonus
    ['', '', '', '', '', '', '', '', '', '', '', '', ''] // empty template row
  ]);
  const { map, stat } = aggregate(recs);
  assert.equal(stat.valid, 3);
  assert.equal(stat.invalid, 1);
  const f = map.get('futricafufu');
  assert.deepEqual([f.t, f.v, f.b, f.tt, f.sh], [2, 27, 2, 1, 1]);
  assert.equal(map.get('bubuncantiq').v, 15);
});

test('detail block is found next to Status even with the A:G summary in the same rows', () => {
  const summary = ['Username', 'Jumlah Video Valid', 'Poin Konten', 'Poin Bonus Views', 'Total Point', 'Tier', 'Hadiah', ''];
  const recs = rowsToRecords([
    summary.concat(HEAD),
    ['zzz', '9', '999', '0', '999', '', '', ''].concat(row('kusty096', 'TikTok', 'Valid', 15, 0, 15))
  ]);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].user, 'kusty096');
  assert.equal(recs[0].points, 15);
});

test('without a header the Rekap Point column order is assumed', () => {
  const recs = rowsToRecords([row('nabilamadhy', 'Shopee', 'Valid', 15, 0, 15)]);
  assert.equal(recs[0].user, 'nabilamadhy');
  assert.equal(recs[0].points, 15);
});

test('a row with an empty Status is skipped and reported by line', () => {
  const { stat } = aggregate(rowsToRecords([HEAD, row('a', 'TikTok', '', 10, 0, 10)]));
  assert.equal(stat.valid, 0);
  assert.deepEqual(stat.skipped, [2]);
});

test('buildState ranks by points 1, 2, 3 without shared places, tiers follow the brief', () => {
  const map = new Map();
  [['a', 3000, 200], ['b', 2000, 140], ['c', 2000, 150], ['d', 1499, 100], ['e', 1500, 100]]
    .forEach(([u, v, t]) => map.set(u, { u, v, t, b: 0, tt: t, sh: 0 }));
  const s = buildState(map);
  assert.deepEqual(s.top.map((x) => x.u + x.r), ['a1', 'c2', 'b3', 'e4', 'd5']);
  assert.deepEqual(s.totals.tiers, { 1: 1, 2: 2, 3: 1 });
  assert.equal(s.totals.creators, 5);
  assert.equal(tierOf(1499), 0);
  assert.equal(tierOf(1500), 3);
  assert.equal(tierOf(2999), 2);
  assert.equal(tierOf(3000), 1);
});
