'use strict';

const { aggregate, buildState } = require('./aggregate');

/* Polls every source on an interval and keeps one merged state in memory.
   If a source fails, its last good records are reused (marked stale) so a
   flaky Sheet never wipes the board on the TV. */
function createCollector(sources, opts) {
  const pollMs = opts.pollMs;
  const last = new Map(); // source name -> { records, fetchedAt }
  const status = {};
  let state = null, timer = null, running = null;

  sources.forEach((s) => { status[s.name] = { ok: false, error: null, fetchedAt: null, rows: 0, valid: 0, invalid: 0, skipped: 0 }; });

  async function refreshOne(src) {
    const st = status[src.name];
    try {
      const records = await src.fetch();
      last.set(src.name, { records, fetchedAt: new Date().toISOString() });
      st.ok = true; st.error = null;
    } catch (e) {
      st.ok = false; st.error = e.message || String(e);
      console.error('[' + src.name + '] ' + st.error);
    }
    const prev = last.get(src.name);
    st.fetchedAt = prev ? prev.fetchedAt : null;
    st.stale = !st.ok && !!prev;
  }

  async function refresh() {
    if (running) return running;
    running = (async () => {
      await Promise.all(sources.map(refreshOne));
      if (!last.size) return; // nothing has ever loaded: keep state null so the page knows
      // the sources are alternatives for the same sheet: use the first one that has data,
      // so the same content is never counted twice
      const src = sources.find((s) => last.has(s.name));
      sources.forEach((s) => {
        const st = status[s.name], got = last.get(s.name);
        if (!got) { st.rows = st.valid = st.invalid = st.skipped = 0; st.skippedLines = []; return; }
        const r = aggregate(got.records);
        st.rows = r.stat.rows; st.valid = r.stat.valid; st.invalid = r.stat.invalid; st.skipped = r.stat.skipped.length;
        st.skippedLines = r.stat.skipped.slice(0, 6);
        st.used = s === src;
      });
      const got = last.get(src.name);
      state = buildState(aggregate(got.records).map, { updatedAt: got.fetchedAt });
    })().finally(() => { running = null; });
    return running;
  }

  return {
    start() {
      const p = refresh();
      timer = setInterval(refresh, pollMs);
      return p;
    },
    stop() { clearInterval(timer); },
    refresh,
    snapshot() {
      return { state, sources: JSON.parse(JSON.stringify(status)), pollMs };
    }
  };
}

module.exports = { createCollector };
