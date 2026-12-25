/**
 * diff.js — "what is wrong with this reference": field-by-field comparison of
 * the user's text with the matched record, and the entry that results once
 * the user has chosen which value to keep.
 *
 * The local parse can be wrong, so a difference is only reported when the
 * record's value does not appear anywhere in the user's text.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};

  const LABEL = { title: 'Title', authors: 'Authors', year: 'Year', venue: 'Venue', volume: 'Volume', number: 'Issue', pages: 'Pages', doi: 'DOI' };
  const DROP = new Set(['the', 'of', 'on', 'and', 'in', 'for', 'a', 'an', 'proc', 'proceedings', 'annual', 'international', 'intl', 'int', 'volume', 'vol']);

  const letters = s => AC.stripDiacritics(s || '').toLowerCase();
  const words = s => letters(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && !DROP.has(w) && !/^\d+(?:st|nd|rd|th)?$/.test(w));

  /** "commun" ~ "communications", "natl" ~ "national": same first letter, letters in order. */
  function abbreviates(a, b) {
    if (a === b) return true;
    if (a.length < 2 || a.length >= b.length || a[0] !== b[0]) return false;
    let i = 0; for (const c of b) if (c === a[i]) i++;
    return i === a.length;
  }
  /** Same journal/conference, allowing abbreviations, acronyms and extra words. */
  function sameVenue(x, y) {
    const a = words(x), b = words(y);
    if (!a.length || !b.length) return true;                          // nothing meaningful to compare
    const [s, l] = a.length <= b.length ? [a, b] : [b, a];
    const hit = s.filter(w => l.some(v => abbreviates(w, v) || abbreviates(v, w))).length / s.length;
    if (hit >= 0.75) return true;
    const acr = t => (String(t).match(/\b[A-Z][A-Za-z]*[A-Z]{1,}[A-Za-z]*\b/g) || []).map(letters).filter(w => w.length >= 3 && !['ieee', 'acm'].includes(w));
    const A = acr(x), B = acr(y);
    if (A.some(w => B.includes(w))) return true;
    const initials = v => words(v).map(w => w[0]).join('');
    return A.some(w => initials(y).includes(w.replace(/[^a-z]/g, ''))) || B.some(w => initials(x).includes(w.replace(/[^a-z]/g, '')));
  }

  /** "436-44" -> [436, 444] */
  function pageRange(p) {
    const m = String(p || '').match(/^([a-z]*)(\d+)(?:\s*-+\s*([a-z]*)(\d+))?$/i);
    if (!m) return null;
    let end = m[4] || '';
    if (end && end.length < m[2].length) end = m[2].slice(0, m[2].length - end.length) + end;
    return [m[1].toLowerCase() + m[2], end ? (m[3] || m[1]).toLowerCase() + end : ''];
  }
  function samePages(a, b) {
    const x = pageRange(a), y = pageRange(b);
    if (!x || !y) return AC.normWord(a) === AC.normWord(b);
    return x[0] === y[0] && (!x[1] || !y[1] || x[1] === y[1]);
  }

  const fam = a => AC.normWord(AC.familyName(a));
  const showAuthors = list => { const n = list.filter(a => a !== 'others').map(a => a.replace(/[{}]/g, '')); return n.slice(0, 6).join('; ') + (n.length > 6 || list.includes('others') ? '; et al.' : ''); };
  const inText = (raw, v) => new RegExp(`(?<![\\w.])${String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i').test(raw);

  /** @returns {Array<{field,label,kind:'differs'|'missing',yours,record,note}>} */
  function compare(parsed, entry) {
    const out = [], raw = parsed.raw || '', isBib = !!parsed.bib;
    const add = (field, kind, yours, record, note = '') => out.push({ field, label: LABEL[field], kind, yours, record, note });

    // title — only when we are sure which part of the text is the title
    const T = AC.match.tokens;
    if (parsed.title && entry.title && !AC.match.exactTitle(parsed.title, entry.title)) {
      const sim = AC.match.jaccard(T(parsed.title), T(entry.title));
      const contained = AC.match.containsTitle(parsed.title, entry.title);
      const spelled = AC.normWord(raw).includes(AC.normWord(entry.title));       // record's exact title is in the text: we just parsed it badly
      if (!spelled && (contained || sim >= 0.5)) add('title', 'differs', parsed.title, entry.title, contained ? 'Subtitle or extra words on one side' : '');
    }

    // authors
    const mine = (parsed.authors || []).filter(a => a !== 'others'), rec = (entry.authors || []).filter(a => a !== 'others');
    if (mine.length && rec.length) {
      const R = rec.map(fam), known = mine.filter(a => R.some(r => r === fam(a) || r.endsWith(fam(a)) || fam(a).endsWith(r)));
      const unknown = mine.filter(a => !known.includes(a));
      if (known.length && known.length >= mine.length / 2) {                       // otherwise the author block was not parsed reliably
        const etal = (parsed.authors || []).includes('others') || /\bet\.? al\b/i.test(raw);
        const absent = rec.filter(a => !AC.normWord(raw).includes(fam(a)));
        if (unknown.length) add('authors', 'differs', showAuthors(parsed.authors), showAuthors(entry.authors), `Not in the record: ${unknown.map(AC.familyName).join(', ')}`);
        else if (!etal && absent.length) add('authors', 'differs', showAuthors(parsed.authors), showAuthors(entry.authors), `Left out: ${absent.slice(0, 4).map(AC.familyName).join(', ')}${absent.length > 4 ? '…' : ''}`);
      }
    } else if (isBib && !mine.length && rec.length) add('authors', 'missing', '', showAuthors(entry.authors));

    // year
    if (parsed.year && entry.year && parsed.year !== entry.year && !inText(raw, entry.year))
      add('year', 'differs', parsed.year, entry.year, Math.abs(parsed.year - entry.year) === 1 ? 'One year apart — often online-first versus print' : entry.type === 'book' ? 'Catalogues often give the first-edition year' : '');
    else if (!parsed.year && entry.year) add('year', 'missing', '', entry.year);

    // venue
    const vMine = parsed.journal || parsed.booktitle, vRec = entry.journal || entry.booktitle;
    if (vMine && vRec && !sameVenue(vMine, vRec) && !inText(raw.replace(/https?:\/\/\S+|\b10\.\d{4,9}\/\S+/g, ' '), vRec)) add('venue', 'differs', vMine, vRec);
    else if (!vMine && vRec && isBib) add('venue', 'missing', '', vRec);

    // numbers
    for (const f of ['volume', 'number', 'pages']) {
      const a = parsed[f], b = entry[f];
      if (!b || (f === 'pages' && /^1-\d+$/.test(b) && a)) continue;               // "1-12" is usually just an article length
      const same = f === 'pages' ? samePages(a, b) : AC.normWord(a) === AC.normWord(b);
      if (a) { if (!same && !inText(raw, b)) add(f, 'differs', a, b); }
      else if (!inText(raw, b) && !(f === 'pages' && inText(raw, (pageRange(b) || [b])[0]))) add(f, 'missing', '', b);
    }

    // DOI
    if (entry.doi) {
      if (parsed.doi && parsed.doi !== entry.doi) add('doi', 'differs', parsed.doi, entry.doi);
      else if (!parsed.doi) add('doi', 'missing', '', entry.doi);
    }
    return out;
  }

  const venueField = e => (e.type === 'inproceedings' || e.type === 'incollection' ? 'booktitle' : 'journal');

  /** The entry to export: the record, except for fields where the user chose to keep their own value. */
  function finalEntry(parsed, record, keep = {}) {
    const e = Object.assign({}, record, { authors: (record.authors || []).slice() });
    for (const f of Object.keys(keep)) {
      if (!keep[f]) continue;
      if (f === 'venue') e[venueField(e)] = parsed.journal || parsed.booktitle || '';
      else if (f === 'authors') e.authors = parsed.authors.slice();
      else e[f] = parsed[f] || '';
    }
    return e;
  }

  /** Changes to write into the user's own .bib entry: accepted differences plus missing fields. */
  function bibChanges(parsed, record, issues, keep = {}) {
    const ch = {};
    for (const x of issues) {
      if (keep[x.field]) continue;
      if (x.field === 'venue') ch[parsed.booktitle ? 'booktitle' : parsed.journal ? 'journal' : venueField(record)] = record.journal || record.booktitle;
      else ch[x.field] = record[x.field];
    }
    return ch;
  }

  AC.diff = { compare, finalEntry, bibChanges, sameVenue, samePages, pageRange };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
