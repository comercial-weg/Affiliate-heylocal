'use strict';

/* The "Rekap Point" tab of the tracking spreadsheet, read with a Google
   service account, so the spreadsheet stays private (it also holds the
   registration form with phone numbers). Read-only: the token asks for
   spreadsheets.readonly only.

   One Sheets API call per refresh (values.get of SHEET_RANGE, unformatted
   numbers). The API allows 60 reads per minute; the board reads at most once
   per POLL_MS / CACHE_SECONDS per instance, far below that. */

const { rowsToRecords } = require('../aggregate');

/* Signing uses WebCrypto (globalThis.crypto.subtle), so the same code runs on
   Node 22, Cloudflare Workers and Vercel without node:crypto or Buffer. */

const SCOPES = 'https://www.googleapis.com/auth/spreadsheets.readonly';

function createGoogleSheetSource(cfg) {
  const key = serviceAccount(cfg);
  const id = spreadsheetIdOf(cfg.spreadsheet);
  if (!id) throw new Error('Isi SPREADSHEET_ID (link atau ID Google Sheet tracking)');
  const range = cfg.range || "'Rekap Point'!I3:U";
  const urls = Object.assign({
    token: 'https://oauth2.googleapis.com/token',
    sheets: 'https://sheets.googleapis.com/v4/spreadsheets'
  }, cfg.urls);
  let token = null, tokenExp = 0, getting = null;

  async function accessToken() {
    if (token && Date.now() < tokenExp - 60e3) return token;
    getting = getting || (async () => {
      const now = Math.floor(Date.now() / 1000);
      const jwt = await signJwt({ iss: key.email, scope: SCOPES, aud: urls.token, iat: now, exp: now + 3600 }, await key.privateKey());
      const res = await fetch(urls.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
        signal: AbortSignal.timeout(15000)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.access_token) throw new Error('Login akun layanan gagal: ' + (body.error_description || body.error || 'HTTP ' + res.status));
      token = body.access_token; tokenExp = Date.now() + (body.expires_in || 3600) * 1000;
      return token;
    })().finally(() => { getting = null; });
    return getting;
  }

  // raw rows of any range of the same spreadsheet (the Rekap Point detail, or the scarf recap)
  async function values(r) {
    const q = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', majorDimension: 'ROWS' });
    const url = urls.sheets + '/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(r) + '?' + q;
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + await accessToken() }, signal: AbortSignal.timeout(20000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body.error && body.error.message ? body.error.message : 'HTTP ' + res.status;
      if (res.status === 403 || res.status === 404) throw new Error('Sheet tidak bisa dibaca (' + msg + '). Share Sheet ke ' + key.email + ' sebagai Viewer');
      throw new Error('HTTP ' + res.status + ': ' + msg);
    }
    return body.values || [];
  }

  return {
    name: 'gsheet',
    values,
    async fetch() { return rowsToRecords(await values(range)); },
    close: async () => {}
  };
}

/* GOOGLE_SERVICE_ACCOUNT_JSON (the downloaded key file, pasted whole) or
   GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY. */
function serviceAccount(cfg) {
  let email = cfg.email, pem = cfg.privateKey;
  if (cfg.json) {
    const j = parseKeyJson(cfg.json);
    email = j.client_email; pem = j.private_key;
    if (!email || !pem) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON terbaca, tapi tidak berisi client_email dan private_key. Pastikan yang ditempel adalah file key JSON akun layanan (bukan file OAuth client)');
  }
  if (!email || !pem) throw new Error('Isi GOOGLE_SERVICE_ACCOUNT_JSON (atau GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY)');
  // keys pasted into one-line env vars arrive with literal \n
  pem = String(pem).replace(/\\n/g, '\n');
  const m = pem.match(/-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/);
  let der;
  try { der = m && fromBase64(m[1].replace(/\s+/g, '')); } catch (e) { der = null; }
  if (!der || der.length < 100) throw new Error('Kunci privat akun layanan tidak valid');
  let imported = null;
  const privateKey = () => (imported = imported || crypto.subtle.importKey('pkcs8', der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
    .catch((e) => { imported = null; throw new Error('Kunci privat akun layanan tidak valid'); }));
  return { email, privateKey };
}

/* The key file pasted into a dashboard field often arrives slightly changed:
   wrapped in quotes, as a JSON string of the JSON, with real line breaks inside
   private_key, with curly quotes, or base64-encoded. Each of those is repaired
   here; if nothing works the error says what the value looks like (never the
   value itself). */
function parseKeyJson(raw) {
  // a Cloudflare variable of type "JSON" arrives already parsed, as an object
  if (raw && typeof raw === 'object') return raw;
  let v = String(raw).replace(/^\uFEFF/, '').trim();
  const tries = [];
  const push = (x) => { if (x && !tries.includes(x)) tries.push(x); };
  push(v);
  if (/^'[\s\S]*'$/.test(v)) push(v.slice(1, -1).trim());          // 'single-quoted'
  push(escapeNewlinesInStrings(v));                                 // real newlines inside "private_key"
  push(v.replace(/[\u201C\u201D]/g, '"'));                          // curly quotes from an editor
  if (!/^[{"']/.test(v)) { try { push(atob(v.replace(/\s+/g, '')).trim()); } catch (e) { /* not base64 */ } }
  for (let i = 0; i < tries.length; i++) {
    let j;
    try { j = JSON.parse(tries[i]); } catch (e) { continue; }
    if (typeof j === 'string') { try { j = JSON.parse(escapeNewlinesInStrings(j.trim())); } catch (e) { continue; } }
    if (j && typeof j === 'object') return j;
  }
  throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON yang valid (' + describe(v) + '). ' +
    'Buka file key .json dengan Notepad/TextEdit, salin seluruh isinya dari { sampai }, lalu tempel ulang sebagai Secret tanpa tambahan apa pun');
}
function escapeNewlinesInStrings(t) {
  let out = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q && c === '\\') { out += c + (t[i + 1] || ''); i++; continue; }
    if (c === '"') q = !q;
    if (q && (c === '\n' || c === '\r')) { if (c === '\n') out += '\\n'; continue; }
    out += c;
  }
  return out;
}
// shape only, safe to show: length, first/last character, whether the key fields are there
function describe(v) {
  const first = v.charAt(0), last = v.charAt(v.length - 1);
  const shown = (c) => (/[{}"'\[\]]/.test(c) ? c : c ? 'huruf/angka' : 'kosong');
  return v.length + ' karakter, diawali ' + shown(first) + ', diakhiri ' + shown(last) +
    (/client_email/.test(v) ? ', ada client_email' : ', tidak ada client_email') +
    (/private_key/.test(v) ? ', ada private_key' : ', tidak ada private_key');
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function base64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signJwt(claims, privateKey) {
  const te = new TextEncoder();
  const enc = (o) => base64url(te.encode(JSON.stringify(o)));
  const head = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc(claims);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, te.encode(head));
  return head + '.' + base64url(new Uint8Array(sig));
}

function spreadsheetIdOf(s) {
  const v = String(s || '').trim();
  const m = v.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(v) ? v : '');
}

module.exports = { createGoogleSheetSource, spreadsheetIdOf };
