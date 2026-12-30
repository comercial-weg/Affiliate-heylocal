'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createCollector } = require('./collector');
const { loadConfig, createSources } = require('./config');
const { createScarf } = require('./scarf');

try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch (e) { /* no .env: use the real environment */ }

const config = loadConfig(process.env);
const sources = createSources(config, console.warn);
if (!sources.length) {
  console.error('Tidak ada sumber data. Isi SPREADSHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON, atau SHEET_URL (lihat .env.example).');
  process.exit(1);
}

const collector = createCollector(sources, { pollMs: config.pollMs });
const scarf = createScarf(sources, { range: process.env.SCARF_RANGE, cacheSeconds: Math.round(config.pollMs / 1000) });

const PUBLIC = path.join(__dirname, '..', 'public');
// fixed whitelist: nothing outside these files can be requested
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/scarf': ['scarf.html', 'text/html; charset=utf-8'],
  '/scarf.html': ['scarf.html', 'text/html; charset=utf-8'],
  '/logo.png': ['logo.png', 'image/png'],
  '/favicon.ico': ['favicon.ico', 'image/x-icon'],
  '/favicon.png': ['favicon.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png']
};

function send(res, code, type, body, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' }, extra || {}));
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Method not allowed');

  if (url.pathname === '/api/state') {
    return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(collector.snapshot()), { 'Cache-Control': 'no-store' });
  }
  if (url.pathname === '/api/scarf') {
    scarf.handle().then((out) => send(res, out.status, 'application/json; charset=utf-8', JSON.stringify(out.body), { 'Cache-Control': 'no-store' }));
    return;
  }
  if (url.pathname === '/healthz') {
    const snap = collector.snapshot();
    const ok = Object.values(snap.sources).some((s) => s.ok);
    return send(res, ok ? 200 : 503, 'application/json', JSON.stringify({ ok, sources: snap.sources }), { 'Cache-Control': 'no-store' });
  }
  const file = STATIC[url.pathname];
  if (!file) return send(res, 404, 'text/plain', 'Not found');
  fs.readFile(path.join(PUBLIC, file[0]), (err, buf) => {
    if (err) return send(res, 500, 'text/plain', 'Gagal membaca file');
    send(res, 200, file[1], req.method === 'HEAD' ? undefined : buf, { 'Cache-Control': /\.(png|ico)$/.test(file[0]) ? 'public, max-age=86400' : 'no-cache' });
  });
});

collector.start().then(() => {
  const snap = collector.snapshot();
  Object.entries(snap.sources).forEach(([name, s]) => {
    console.log('[' + name + '] ' + (s.ok ? s.valid + ' konten valid, ' + s.invalid + ' tidak valid, ' + s.skipped + ' dilewati' : 'gagal: ' + s.error));
  });
});

server.listen(config.port, () => {
  console.log('Leaderboard Locallady Creator di http://localhost:' + config.port + ' (sumber: ' + sources.map((s) => s.name).join(' + ') + ', poll ' + config.pollMs / 1000 + ' dtk)');
});

function shutdown() {
  collector.stop();
  server.close();
  Promise.all(sources.map((s) => s.close())).finally(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
