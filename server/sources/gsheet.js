'use strict';

/* The "Rekap Point" tab of the tracking spreadsheet, read with a Google
   service account, so the spreadsheet stays private (it also holds the
   registration form with phone numbers). Read-only: the token asks for
   spreadsheets.readonly only.

   One Sheets API call per refresh (values.get of SHEET_RANGE, unformatted
   numbers). The API allows 60 reads per minute; the board reads at most once
   per POLL_MS / CACHE_SECONDS per instance, far below that. */

const crypto = require('node:crypto');
const { rowsToRecords } = require('../aggregate');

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
      const jwt = signJwt({ iss: key.email, scope: SCOPES, aud: urls.token, iat: now, exp: now + 3600 }, key.privateKey);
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

  return {
    name: 'gsheet',
    async fetch() {
      const q = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', majorDimension: 'ROWS' });
      const url = urls.sheets + '/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) + '?' + q;
      const res = await fetch(url, { headers: { Authorization: 'Bearer ' + await accessToken() }, signal: AbortSignal.timeout(20000) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = body.error && body.error.message ? body.error.message : 'HTTP ' + res.status;
        if (res.status === 403 || res.status === 404) throw new Error('Sheet tidak bisa dibaca (' + msg + '). Share Sheet ke ' + key.email + ' sebagai Viewer');
        throw new Error('HTTP ' + res.status + ': ' + msg);
      }
      return rowsToRecords(body.values || []);
    },
    close: async () => {}
  };
}

/* GOOGLE_SERVICE_ACCOUNT_JSON (the downloaded key file, pasted whole) or
   GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY. */
function serviceAccount(cfg) {
  let email = cfg.email, pem = cfg.privateKey;
  if (cfg.json) {
    let j;
    try { j = JSON.parse(cfg.json); } catch (e) { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON yang valid'); }
    email = j.client_email; pem = j.private_key;
  }
  if (!email || !pem) throw new Error('Isi GOOGLE_SERVICE_ACCOUNT_JSON (atau GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY)');
  // keys pasted into one-line env vars arrive with literal \n
  pem = String(pem).replace(/\\n/g, '\n');
  let privateKey;
  try { privateKey = crypto.createPrivateKey(pem); } catch (e) { throw new Error('Kunci privat akun layanan tidak valid'); }
  return { email, privateKey };
}

function signJwt(claims, privateKey) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc(claims);
  return head + '.' + crypto.sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url');
}

function spreadsheetIdOf(s) {
  const v = String(s || '').trim();
  const m = v.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(v) ? v : '');
}

module.exports = { createGoogleSheetSource, spreadsheetIdOf };
