'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { createGoogleSheetSource, spreadsheetIdOf } = require('../server/sources/gsheet');
const { sheetCsvUrl, splitRange } = require('../server/sources/sheet');

const ID = '1xfFtFp2LeXn1QCByPm_HbU5qee2Q0au_Hxpe-b-PZBM';

function fakeGoogle(handler) {
  return new Promise((resolve) => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => { seen.push({ url: req.url, auth: req.headers.authorization, body }); handler(req, res, body); });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, seen, base: 'http://127.0.0.1:' + srv.address().port }));
  });
}
let lastPublicKey = null;
function key() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  lastPublicKey = publicKey;
  // pasted into a one-line env var: real newlines become literal \n
  return JSON.stringify({ client_email: 'board@test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
}

test('spreadsheetIdOf accepts a link or a bare ID', () => {
  assert.equal(spreadsheetIdOf('https://docs.google.com/spreadsheets/d/' + ID + '/edit?gid=1#gid=1'), ID);
  assert.equal(spreadsheetIdOf(ID), ID);
  assert.equal(spreadsheetIdOf('nope'), '');
});

test('gsheet: logs in with the service account, reads the range, reuses the token', async () => {
  const g = await fakeGoogle((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/token') return res.end(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    res.end(JSON.stringify({ values: [
      ['Baris Form', 'Username', 'Platform', 'Tanggal', 'Link', 'Views', 'Akun', 'Cek', 'Status', 'Boost', 'Poin Konten', 'Poin Bonus Views', 'Total Poin'],
      [2, 'Futricafufu', 'TikTok', 46001, 'x', '', true, '', 'Valid', 'Ya', 15, 0, 15]
    ] }));
  });
  try {
    const src = createGoogleSheetSource({ spreadsheet: ID, json: key(), urls: { token: g.base + '/token', sheets: g.base + '/v4' } });
    const recs = await src.fetch();
    await src.fetch();
    assert.equal(recs.length, 1);
    assert.equal(recs[0].user, 'Futricafufu');
    assert.equal(recs[0].points, 15);
    const reads = g.seen.filter((s) => s.url.startsWith('/v4/'));
    assert.equal(g.seen.filter((s) => s.url === '/token').length, 1, 'token is cached');
    assert.equal(reads.length, 2);
    assert.equal(reads[0].auth, 'Bearer tok');
    assert.ok(reads[0].url.includes(encodeURIComponent("'Rekap Point'!I3:U")));
    assert.ok(reads[0].url.includes('valueRenderOption=UNFORMATTED_VALUE'));
    // the JWT is signed RS256 and asks for read-only access
    const jwt = new URLSearchParams(g.seen[0].body).get('assertion').split('.');
    const claims = JSON.parse(Buffer.from(jwt[1], 'base64url'));
    assert.equal(claims.scope, 'https://www.googleapis.com/auth/spreadsheets.readonly');
    assert.equal(claims.iss, 'board@test.iam.gserviceaccount.com');
    assert.deepEqual(JSON.parse(Buffer.from(jwt[0], 'base64url')), { alg: 'RS256', typ: 'JWT' });
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), lastPublicKey, Buffer.from(jwt[2], 'base64url')), 'RS256 signature verifies');
  } finally { g.srv.close(); }
});

test('gsheet: a sheet not shared with the service account says what to do', async () => {
  const g = await fakeGoogle((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/token') return res.end(JSON.stringify({ access_token: 'tok' }));
    res.statusCode = 403;
    res.end(JSON.stringify({ error: { message: 'The caller does not have permission' } }));
  });
  try {
    const src = createGoogleSheetSource({ spreadsheet: ID, json: key(), urls: { token: g.base + '/token', sheets: g.base + '/v4' } });
    await assert.rejects(src.fetch(), /Share Sheet ke board@test\.iam\.gserviceaccount\.com/);
  } finally { g.srv.close(); }
});

test('gsheet: a broken key is reported at start', () => {
  assert.throws(() => createGoogleSheetSource({ spreadsheet: ID, json: '{' }), /bukan JSON/);
  assert.throws(() => createGoogleSheetSource({ spreadsheet: ID, json: JSON.stringify({ client_email: 'a', private_key: 'x' }) }), /tidak valid/);
  assert.throws(() => createGoogleSheetSource({ spreadsheet: ID, json: JSON.stringify({ client_email: 'a', private_key: '-----BEGIN PRIVATE KEY-----\\n!!!\\n-----END PRIVATE KEY-----' }) }), /tidak valid/);
});

test('gsheet: the key survives the ways it gets mangled when pasted into a dashboard', () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const obj = { type: 'service_account', client_email: 'a@b.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const good = JSON.stringify(obj, null, 2);
  const variants = {
    asIs: good,
    object: obj, // Cloudflare variable of type JSON
    singleQuoted: "'" + good + "'",
    jsonString: JSON.stringify(good),
    realNewlinesInKey: good.replace(/\\n/g, '\n'),
    curlyQuotes: good.replace(/"/g, (m, i) => (i % 2 ? '\u201C' : '\u201D')),
    base64: Buffer.from(good).toString('base64')
  };
  for (const [name, json] of Object.entries(variants)) {
    assert.doesNotThrow(() => createGoogleSheetSource({ spreadsheet: ID, json }), name);
  }
  // cut short: the error describes the value's shape, never its content
  assert.throws(() => createGoogleSheetSource({ spreadsheet: ID, json: good.slice(0, 300) }),
    (e) => /bukan JSON yang valid \(300 karakter, diawali \{/.test(e.message) && !e.message.includes('PRIVATE'));
  assert.throws(() => createGoogleSheetSource({ spreadsheet: ID, json: '{"installed":{"client_id":"x"}}' }), /bukan file OAuth client/);
});

test('sheet link: builds the CSV URL of the Rekap Point range', () => {
  assert.deepEqual(splitRange("'Rekap Point'!I3:U"), { tab: 'Rekap Point', cells: 'I3:U' });
  const u = sheetCsvUrl('https://docs.google.com/spreadsheets/d/' + ID + '/edit#gid=5', splitRange("'Rekap Point'!I3:U"));
  assert.equal(u, 'https://docs.google.com/spreadsheets/d/' + ID + '/gviz/tq?tqx=out:csv&headers=0&sheet=Rekap%20Point&range=I3%3AU');
  const pub = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?gid=1&single=true&output=csv';
  assert.equal(sheetCsvUrl(pub, {}), pub);
});
