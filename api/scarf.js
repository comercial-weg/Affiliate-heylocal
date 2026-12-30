'use strict';

/* Vercel Function behind /api/scarf (Scarf Bloom Week). The logic lives in
   server/scarf.js through server/api.js. */

const { createApi } = require('../server/api');

const api = createApi(process.env);
const STALE = 86400;

module.exports = async (req, res) => {
  const out = await api.handle('/api/scarf');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (out.cacheSeconds) {
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=' + out.cacheSeconds + ', stale-while-revalidate=' + STALE + ', stale-if-error=' + STALE);
  }
  res.statusCode = out.status;
  res.end(JSON.stringify(out.body));
};
