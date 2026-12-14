/**
 * Halaman peringkat untuk peserta Locallady Creator.
 * Tempel file ini (Code.gs) dan Index.html ke Extensions > Apps Script di sheet
 * "Tracking Video Open Plan", lalu Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 *
 * Halaman hanya menerima username, platform, dan total poin per video valid,
 * jadi isi sheet lainnya (link, form pendaftaran, dll.) tidak ikut terbuka.
 */
const SHEET_NAME = 'Rekap Point';
const FIRST_ROW = 4;   // baris pertama data rincian
const FIRST_COL = 9;   // kolom I
const NUM_COLS = 13;   // I s/d U

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Peringkat Locallady Creator · Heylocal')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getData() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  const last = sheet.getLastRow();
  if (last < FIRST_ROW) return { rows: [] };
  const values = sheet.getRange(FIRST_ROW, FIRST_COL, last - FIRST_ROW + 1, NUM_COLS).getValues();
  // index: 1 Username, 2 Platform, 8 Status, 12 Total Poin
  const rows = values
    .filter(r => String(r[1]).trim() !== '' && String(r[8]).trim().toLowerCase() === 'valid')
    .map(r => [String(r[1]).trim().toLowerCase(), String(r[2]).trim(), Number(r[12]) || 0]);
  return { rows: rows };
}
