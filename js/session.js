/**
 * session.js — keeps a finished (or half-finished) check in this browser so a
 * refresh loses nothing, and lets it be saved to / opened from a file.
 *
 * An opened file is untrusted, so restore() rebuilds every value from a
 * whitelist instead of using the object as it comes.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};
  const KEY = 'ac-session';

  const str = (v, max = 5000) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
  const arr = (v, max = 500) => (Array.isArray(v) ? v.slice(0, max) : []);
  const pick = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);
  const url = v => (/^https?:\/\//i.test(str(v)) ? str(v, 2000) : '');
  const SOURCES = ['crossref', 'openalex', 'datacite', 'europepmc', 'semantic', 'doiresolver', 'openlibrary', 'googlebooks', 'local'];
  const TYPES = ['article', 'inproceedings', 'incollection', 'book', 'techreport', 'phdthesis', 'misc'];
  const TEXT = ['title', 'journal', 'booktitle', 'publisher', 'year', 'volume', 'number', 'pages', 'address', 'editor', 'note', 'doi', 'arxiv', 'isbn', 'pmid', 'publishedDoi', 'abstract'];

  function entry(e) {
    e = e && typeof e === 'object' ? e : {};
    const o = { type: pick(e.type, TYPES, 'misc'), authors: arr(e.authors).map(a => str(a, 200)).filter(Boolean), url: url(e.url), oaUrl: url(e.oaUrl), retracted: e.retracted === true, preprint: e.preprint === true, venueUnconfirmed: e.venueUnconfirmed === true, source: pick(e.source, SOURCES, 'local') };
    TEXT.forEach(k => { o[k] = str(e[k]); });
    return o;
  }
  function parsed(p) {
    const o = entry(p); p = p && typeof p === 'object' ? p : {};
    o.raw = str(p.raw, 20000); o.format = str(p.format, 20); o.kind = str(p.kind, 20);
    o.titleCandidates = arr(p.titleCandidates, 5).map(t => str(t));
    o.preprint = o.doi || o.arxiv ? AC.preprint.identify(o.doi || 'arXiv:' + o.arxiv) : null;
    if (p.bib && typeof p.bib === 'object') o.bib = { type: str(p.bib.type, 40).replace(/\W/g, '') || 'misc', key: str(p.bib.key, 200), text: str(p.bib.text, 50000), lead: str(p.bib.lead, 20000), fields: arr(p.bib.fields, 80).map(f => ({ name: str(f && f.name, 60), raw: str(f && f.raw, 50000), value: str(f && f.value, 50000) })).filter(f => f.name) };
    return o;
  }
  function result(r) {
    if (!r || typeof r !== 'object' || !['verified', 'review', 'notfound', 'error'].includes(r.status)) return null;
    const cand = c => ({ cand: entry(c && c.cand), score: +(c && c.score) || 0 });
    return {
      status: r.status, score: Math.max(0, Math.min(1, +r.score || 0)), source: pick(r.source, SOURCES, 'local'), via: '', errors: {},
      entry: entry(r.entry), candidates: arr(r.candidates, 6).map(cand), evidence: arr(r.evidence, 9).filter(s => SOURCES.includes(s)),
      flags: arr(r.flags, 30).map(f => ({ level: pick(f && f.level, ['bad', 'warn', 'info'], 'info'), text: str(f && f.text, 1000) })),
      issues: arr(r.issues, 12).map(x => ({ field: pick(x && x.field, ['title', 'authors', 'year', 'venue', 'volume', 'number', 'pages', 'doi'], ''), label: str(x && x.label, 40), kind: pick(x && x.kind, ['differs', 'missing'], 'differs'), yours: str(x && x.yours), record: str(x && x.record), note: str(x && x.note, 400) })).filter(x => x.field),
      published: r.published && r.published.entry ? { entry: entry(r.published.entry), how: str(r.published.how, 200), linked: r.published.linked === true } : null
    };
  }

  /** @throws if this is not a session file */
  function restore(data) {
    if (!data || data.v !== 1 || !Array.isArray(data.items)) throw new Error('That JSON file is not an AuthentiCite session.');
    return {
      text: str(data.text, 5e6), preamble: str(data.preamble, 1e5), skipped: str(data.skipped, 1e6), savedAt: +data.savedAt || 0, own: str(data.own, 300),
      items: data.items.slice(0, 5000).map((it, i) => {
        it = it && typeof it === 'object' ? it : {};
        const keep = {}; if (it.keep && typeof it.keep === 'object') ['title', 'authors', 'year', 'venue', 'volume', 'number', 'pages', 'doi'].forEach(k => { if (it.keep[k] === true) keep[k] = true; });
        return { i, raw: str(it.raw, 20000), parsed: parsed(it.parsed), result: result(it.result), running: false, message: '', decision: pick(it.decision, ['auto', 'accept', 'reject'], 'auto'), override: typeof it.override === 'string' ? str(it.override, 50000) : null, pick: 0, keep, usePublished: it.usePublished === true };
      })
    };
  }

  function serialise(state, slim) {
    const thin = c => { const { raw, byIdentifier, ...o } = c; if (slim) delete o.abstract; return o; };
    return {
      v: 1, savedAt: Date.now(), text: state.text, preamble: state.preamble || '', skipped: state.skipped || '', own: state.own || '',
      items: state.items.map(it => ({
        raw: it.raw, parsed: it.parsed, decision: it.decision, override: it.override, keep: it.keep, usePublished: it.usePublished,
        result: it.result && { status: it.result.status, score: it.result.score, source: it.result.source, flags: it.result.flags, issues: it.result.issues, evidence: it.result.evidence,
          entry: thin(it.result.entry), published: it.result.published && { entry: thin(it.result.published.entry), how: it.result.published.how, linked: it.result.published.linked },
          candidates: it.result.candidates.map(c => ({ score: c.score, cand: Object.assign(thin(c.cand), { abstract: '' }) })) }
      }))
    };
  }

  /** @returns {boolean} false when the browser refused to store it */
  function save(state) {
    for (const slim of [false, true]) try { localStorage.setItem(KEY, JSON.stringify(serialise(state, slim))); return true; } catch (_) {}   // second try without abstracts if storage is full
    return false;
  }
  function load() { try { const v = localStorage.getItem(KEY); return v ? restore(JSON.parse(v)) : null; } catch (_) { return null; } }
  function clear() { try { localStorage.removeItem(KEY); } catch (_) {} }

  AC.session = { KEY, save, load, clear, serialise, restore };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
