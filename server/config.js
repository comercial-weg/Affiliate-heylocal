'use strict';

const { createGoogleSheetSource } = require('./sources/gsheet');
const { createSheetSource } = require('./sources/sheet');

/* One place that turns environment variables into sources, shared by the
   long-running server (server/index.js) and the Vercel Function (server/api.js). */
function loadConfig(env) {
  return {
    port: parseInt(env.PORT || '3000', 10),
    pollMs: Math.max(5000, parseInt(env.POLL_MS || '60000', 10)),
    sources: (env.DATA_SOURCES || 'gsheet,sheet').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    range: env.SHEET_RANGE || "'Rekap Point'!I3:U",
    gsheet: {
      spreadsheet: env.SPREADSHEET_ID,
      json: env.GOOGLE_SERVICE_ACCOUNT_JSON,
      email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      privateKey: env.GOOGLE_PRIVATE_KEY
    },
    sheet: { url: env.SHEET_URL, gid: env.SHEET_GID || '0' }
  };
}

function createSources(config, log, deps) {
  const sources = [];
  if (config.sources.includes('gsheet')) {
    if (!config.gsheet.spreadsheet) log('[gsheet] SPREADSHEET_ID kosong, sumber Google Sheet (akun layanan) dilewati');
    else {
      try { sources.push(createGoogleSheetSource(Object.assign({ range: config.range }, config.gsheet, deps && deps.gsheet))); }
      catch (e) { log('[gsheet] ' + e.message + ', sumber Google Sheet (akun layanan) dilewati'); }
    }
  }
  if (config.sources.includes('sheet')) {
    if (config.sheet.url) sources.push(createSheetSource(Object.assign({ range: config.range }, config.sheet)));
    else if (!sources.length) log('[sheet] SHEET_URL kosong, sumber Sheet (link) dilewati');
  }
  return sources;
}

module.exports = { loadConfig, createSources };
