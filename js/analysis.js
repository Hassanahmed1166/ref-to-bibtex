/**
 * analysis.js — looks at the reference list as a whole: duplicates and statistics.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};
  const fam = a => AC.normWord(AC.familyName(a));
  const first = e => fam((e.authors || []).find(a => a !== 'others') || '');

  /**
   * Groups of references that are the same work.
   * @param entries  what each reference resolved to (or its own parse)
   * @returns {Array<{items:number[], why:string}>}
   */
  function duplicates(entries) {
    const parent = entries.map((_, i) => i), why = {};
    const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i], b = entries[j];
      let reason = '';
      if (a.doi && a.doi === b.doi) reason = 'same DOI';
      else if (a.title && b.title && AC.normWord(a.title).length >= 10 && first(a) && first(a) === first(b)) {
        const same = AC.match.exactTitle(a.title, b.title) || AC.match.jaccard(AC.match.tokens(a.title), AC.match.tokens(b.title)) >= 0.9;
        const years = !a.year || !b.year || Math.abs(a.year - b.year) <= 3;
        if (same && years) reason = a.doi && b.doi ? (AC.preprint.isPreprint(a) !== AC.preprint.isPreprint(b) ? 'preprint and published version of one paper' : 'same title and first author, different DOIs') : 'same title and first author';
      }
      if (reason) { const r = find(i); parent[find(j)] = r; why[r] = why[r] || reason; }
    }
    const groups = {};
    entries.forEach((_, i) => { (groups[find(i)] = groups[find(i)] || []).push(i); });
    return Object.entries(groups).filter(([, g]) => g.length > 1).map(([r, g]) => ({ items: g, why: why[r] || 'same work' }));
  }

  /** @param rows [{entry, status, published}] ; @param me surnames of the paper's own authors */
  function statistics(rows, me = [], now = new Date().getFullYear()) {
    const E = rows.map(r => r.entry), n = E.length;
    const years = E.map(e => +e.year).filter(y => y > 1500 && y <= now + 1).sort((a, b) => a - b);
    const pct = k => (n ? Math.round(k / n * 100) : 0);
    const mine = me.map(AC.normWord).filter(s => s.length > 1);
    const venues = {};
    E.forEach(e => { const v = e.journal || e.booktitle; if (v) venues[v] = (venues[v] || 0) + 1; });
    const mid = years.length ? (years[(years.length - 1) >> 1] + years[years.length >> 1]) / 2 : null;
    // one bar per year for a short span, otherwise per five years
    const step = years.length && years[years.length - 1] - years[0] > 14 ? 5 : 1, bars = [];
    if (years.length) for (let y = Math.floor(years[0] / step) * step; y <= years[years.length - 1]; y += step) bars.push({ from: y, to: y + step - 1, n: years.filter(v => v >= y && v < y + step).length });
    const self = mine.length ? E.filter(e => (e.authors || []).some(a => mine.includes(fam(a)))).length : null;
    const doi = E.filter(e => e.doi).length, pre = E.filter(e => AC.preprint.isPreprint(e)).length, oa = E.filter(e => e.oaUrl).length, recent = years.filter(y => y > now - 5).length;
    return {
      n, withDoi: doi, doiPct: pct(doi), preprints: pre, preprintPct: pct(pre), openAccess: oa, openPct: pct(oa),
      oldest: years[0] || null, newest: years[years.length - 1] || null, medianAge: mid === null ? null : Math.round((now - mid) * 10) / 10,
      recent, recentPct: years.length ? Math.round(recent / years.length * 100) : 0, bars, step,
      self, selfPct: self === null ? null : pct(self), retracted: E.filter(e => e.retracted).length,
      topVenues: Object.entries(venues).sort((a, b) => b[1] - a[1]).slice(0, 5).filter(([, c]) => c > 1)
    };
  }

  AC.analysis = { duplicates, statistics };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
