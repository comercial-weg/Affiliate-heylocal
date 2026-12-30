'use strict';

const { parseCSV, rowsToRecords } = require('../aggregate');

/* Alternative without a service account: the sheet read through a link.
   Accepts a "Publish to web" CSV link of the Rekap Point tab (only that tab is
   public), or a normal Sheet link / ID shared "Anyone with the link"
   (Viewer). The latter exposes every tab, including the registration form, so
   prefer the service account (gsheet) or Publish to web. */
function sheetCsvUrl(src, opts) {
  const u = String(src || '').trim();
  const o = opts || {};
  const tab = (q) => {
    if (o.tab) q += '&sheet=' + encodeURIComponent(o.tab);
    else q += '&gid=' + (o.gid || '0');
    if (o.cells) q += '&range=' + encodeURIComponent(o.cells);
    return q;
  };
  if (/^https?:/i.test(u)) {
    if (/\/pub(\?|$)|\/pub\?|output=csv|tqx=out:csv/.test(u)) return u;
    const m = u.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (m) {
      const g = u.match(/[#&?]gid=(\d+)/);
      if (g && !o.tab) o.gid = g[1];
      return tab('https://docs.google.com/spreadsheets/d/' + m[1] + '/gviz/tq?tqx=out:csv&headers=0');
    }
    return u;
  }
  return tab('https://docs.google.com/spreadsheets/d/' + u + '/gviz/tq?tqx=out:csv&headers=0');
}

/* "'Rekap Point'!I3:U" -> { tab: 'Rekap Point', cells: 'I3:U' } */
function splitRange(range) {
  const m = String(range || '').match(/^\s*'?(.*?)'?!([A-Z]+\d*:[A-Z]+\d*)\s*$/i);
  return m ? { tab: m[1], cells: m[2] } : {};
}

function createSheetSource(cfg) {
  const url = sheetCsvUrl(cfg.url, Object.assign({ gid: cfg.gid }, splitRange(cfg.range)));
  async function read(u) {
    const res = await fetch(u, { cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' dari Google Sheet');
    const txt = await res.text();
    // a private sheet answers with Google's HTML sign-in page instead of CSV
    if (/^\s*<(!doctype|html)/i.test(txt)) throw new Error('Sheet tidak publik. Pakai akun layanan (SPREADSHEET_ID) atau Publish to web tab Rekap Point');
    return parseCSV(txt);
  }
  return {
    name: 'sheet',
    url,
    // another tab of the same sheet; a "Publish to web" CSV link only holds its own tab
    async values(range) {
      const parts = splitRange(range);
      if (!parts.tab) throw new Error('Range tidak dikenali: ' + range);
      return read(sheetCsvUrl(cfg.url, parts));
    },
    async fetch() { return rowsToRecords(await read(url)); },
    close: async () => {}
  };
}

module.exports = { createSheetSource, sheetCsvUrl, splitRange };
