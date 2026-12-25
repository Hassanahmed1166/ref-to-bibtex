/**
 * bibfile.js — reads an existing .bib library and writes it back with fixes.
 *
 * Every untouched field is written back exactly as it was in the file (same
 * delimiters, same LaTeX), and citation keys never change, so \cite commands
 * in a manuscript keep working.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};

  // ── LaTeX -> Unicode (enough for names and titles) ────────────────────────
  const COMBINING = { '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', k: '\u0328', r: '\u030A', d: '\u0323', b: '\u0331' };
  const SYMBOLS = { ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', i: 'i', j: 'j', dh: 'ð', DH: 'Ð', th: 'þ', TH: 'Þ', textendash: '-', textemdash: '-', textquoteright: "'", textasciitilde: '~', ldots: '...', dots: '...' };
  function decodeLatex(s) {
    return String(s || '')
      .replace(/\\(["'`^~=.])\s*\{?\s*(?:\\([ij])(?![a-zA-Z])\s*|([a-zA-Z]))\s*\}?/g, (m, a, ij, ch) => (ij || ch) + COMBINING[a])
      .replace(/\\([uvHckrdb])\s*\{\s*\\?([a-zA-Z])\s*\}/g, (m, a, ch) => ch + COMBINING[a])
      .replace(/\\([uvHckrdb])\s+([a-zA-Z])/g, (m, a, ch) => ch + COMBINING[a])
      .replace(/\\([a-zA-Z]+)(?:\{\}|\s+|(?![a-zA-Z]))/g, (m, w) => (w in SYMBOLS ? SYMBOLS[w] : m))
      .replace(/\\(?:text[a-z]{2}|emph|mbox|url|href|mathrm|mathbf|mathit)\s*(?=\{)/g, '')
      .replace(/\\([&%$#_{}])/g, '$1').replace(/---?/g, '-').replace(/~/g, ' ')
      .replace(/[{}$]/g, '').replace(/\\[a-zA-Z]+\s?/g, '').replace(/\\/g, '')
      .normalize('NFC').replace(/\s+/g, ' ').trim();
  }

  // ── Reading ───────────────────────────────────────────────────────────────
  const looksLikeBib = text => /^\s*@\s*[a-zA-Z]+\s*[{(]\s*[^\s,{}()=]+\s*,/m.test(text || '');

  /**
   * @returns {{entries:[{type,key,fields:[{name,raw,value}],text,lead}], preamble:string, errors:string[], skipped:string}}
   *   lead: free text (usually % comments) before the entry; skipped: entries that could not be read, verbatim
   */
  function parseBib(text) {
    text = String(text || '').replace(/\r\n?/g, '\n');
    const entries = [], errors = [], strings = {}, preamble = [], skipped = [];
    let i = 0, end = 0;                                          // end: where the last item finished
    const lead = at => { const t = text.slice(end, at).trim(); return t; };
    const ws = () => { while (i < text.length && /\s/.test(text[i])) i++; };

    // Reads one field value (braces, quotes, numbers, macros, joined with #). Returns {raw, value}.
    function readValue() {
      const start = i; let value = '';
      for (;;) {
        ws();
        const c = text[i];
        if (c === '{') {
          let depth = 0; const s = i;
          for (; i < text.length; i++) {
            if (text[i] === '\\') { i++; continue; }
            if (text[i] === '{') depth++;
            else if (text[i] === '}' && --depth === 0) { i++; break; }
          }
          if (depth) throw new Error('unclosed brace');
          value += text.slice(s + 1, i - 1);
        } else if (c === '"') {
          let depth = 0; const s = ++i;
          for (; i < text.length; i++) {
            if (text[i] === '\\') { i++; continue; }
            if (text[i] === '{') depth++; else if (text[i] === '}') depth--;
            else if (text[i] === '"' && depth === 0) break;
          }
          if (i >= text.length) throw new Error('unclosed quote');
          value += text.slice(s, i); i++;
        } else {
          const m = /^[^\s,#{}()"=]+/.exec(text.slice(i, i + 200));
          if (!m) throw new Error('missing value');
          i += m[0].length;
          value += strings[m[0].toLowerCase()] ?? m[0];
        }
        const end = i; ws();
        if (text[i] === '#') { i++; continue; }
        const raw = text.slice(start, end).trim();
        return { raw, value };
      }
    }

    while (i < text.length) {
      const at = text.indexOf('@', i);
      if (at < 0) break;
      // "@" inside running text (an e-mail address in a comment) is not an entry
      const head = /^@\s*([a-zA-Z]+)\s*([{(])/.exec(text.slice(at, at + 80));
      if (!head || (at > 0 && /\S/.test(text[at - 1]) && text[at - 1] !== '}')) { i = at + 1; continue; }
      const type = head[1].toLowerCase(), close = head[2] === '{' ? '}' : ')';
      i = at + head[0].length;
      let key = '';
      try {
        if (type === 'comment') { let d = 1; while (i < text.length && d) { if (text[i] === '{') d++; else if (text[i] === '}') d--; i++; } preamble.push([lead(at), text.slice(at, i)].filter(Boolean).join('\n')); end = i; continue; }
        if (type === 'preamble') { readValue(); ws(); if (text[i] === close) i++; preamble.push([lead(at), text.slice(at, i)].filter(Boolean).join('\n')); end = i; continue; }
        const fields = [];
        if (type !== 'string') {
          const k = /^\s*([^\s,{}]*)\s*(,|(?=[})]))/.exec(text.slice(i, i + 400));
          if (!k) throw new Error('missing citation key');
          key = k[1]; i += k[0].length;
        }
        for (;;) {
          ws();
          if (text[i] === ',') { i++; continue; }
          if (text[i] === close) { i++; break; }
          if (i >= text.length) throw new Error('entry is not closed');
          const n = /^([a-zA-Z][\w:.+-]*)\s*=/.exec(text.slice(i, i + 120));
          if (!n) throw new Error(`unexpected text near "${text.slice(i, i + 20).replace(/\s+/g, ' ')}"`);
          i += n[0].length;
          fields.push(Object.assign({ name: n[1] }, readValue()));
        }
        if (type === 'string') { fields.forEach(f => { strings[f.name.toLowerCase()] = f.value; }); preamble.push([lead(at), text.slice(at, i)].filter(Boolean).join('\n')); end = i; continue; }
        entries.push({ type, key, fields, text: text.slice(at, i), lead: lead(at) }); end = i;
      } catch (e) {
        errors.push(`${key ? `Entry "${key}"` : 'An entry'} could not be read: ${e.message}`);
        const next = text.slice(at + 1).search(/\n\s*@\s*[a-zA-Z]+\s*[{(]/);
        i = next < 0 ? text.length : at + 1 + next;
        skipped.push([lead(at), text.slice(at, i).trim()].filter(Boolean).join('\n')); end = i;
      }
    }
    if (text.slice(end).trim() && entries.length) skipped.push(text.slice(end).trim());
    return { entries, preamble: preamble.join('\n'), errors, skipped: skipped.join('\n\n') };
  }

  const get = (e, ...names) => { for (const n of names) { const f = e.fields.find(x => x.name.toLowerCase() === n); if (f && f.value.trim()) return f.value; } return ''; };

  /** Split "A and B and {C and D}" at brace depth 0 only. */
  function splitNames(v) {
    const out = []; let d = 0, cur = '';
    for (const part of String(v).replace(/\s+/g, ' ').split(/(\s+and\s+|[{}])/i)) {
      if (part === '{') d++; else if (part === '}') d--;
      if (d === 0 && /^\s+and\s+$/i.test(part)) { out.push(cur); cur = ''; } else cur += part;
    }
    out.push(cur);
    return out.map(s => s.trim()).filter(Boolean);
  }
  function bibPerson(n) {
    if (/^others$/i.test(n)) return 'others';
    if (/^\{[^{}]*\}$/.test(n)) return `{${decodeLatex(n)}}`;
    const parts = decodeLatex(n).split(',').map(s => s.trim());
    if (parts.length >= 3) return `${parts[0]} ${parts[1]}, ${parts.slice(2).join(' ')}`;   // von Last, Jr, First
    return AC.personToBib(parts.join(', '));
  }

  const TYPES = { article: 'article', inproceedings: 'inproceedings', conference: 'inproceedings', proceedings: 'book', incollection: 'incollection', inbook: 'incollection', book: 'book', techreport: 'techreport', report: 'techreport', phdthesis: 'phdthesis', mastersthesis: 'phdthesis', thesis: 'phdthesis' };

  /** A .bib entry in the same shape parseReference() returns, so the rest of the pipeline is unchanged. */
  function toParsed(e) {
    const p = AC.emptyEntry('');
    const d = (...n) => decodeLatex(get(e, ...n));
    p.bib = e; p.format = 'bibtex';
    p.type = TYPES[e.type] || 'misc';
    p.title = d('title').replace(/\.$/, '');
    if (d('subtitle')) p.title += ': ' + d('subtitle');
    p.authors = splitNames(get(e, 'author')).map(bibPerson).filter(Boolean);
    p.year = (d('year', 'date').match(/\b(1[5-9]|20)\d{2}\b/) || [''])[0];
    p.journal = d('journal', 'journaltitle'); p.booktitle = d('booktitle');
    p.publisher = d('publisher', 'institution', 'school'); p.address = d('address', 'location');
    p.volume = d('volume'); p.number = d('number', 'issue');
    p.pages = d('pages').replace(/\s*-+\s*/g, '-');
    p.url = get(e, 'url').trim(); p.note = d('note', 'howpublished');
    p.isbn = AC.extractISBN('ISBN ' + d('isbn')) || '';
    const doi = get(e, 'doi').replace(/\\_/g, '_').trim();
    p.doi = AC.extractDOI(doi) || AC.extractDOI(p.url.replace(/\\_/g, '_')) || '';
    const eprint = d('eprint'), ptype = d('archiveprefix', 'eprinttype');
    const pre = AC.preprint.identify([/arxiv/i.test(ptype) || /^\d{4}\.\d{4,5}/.test(eprint) ? 'arXiv:' + eprint : '', p.url, p.journal, p.note, p.doi].join(' '));
    if (pre) { p.preprint = pre; if (pre.server === 'arxiv') p.arxiv = pre.id; if (!p.doi) p.doi = pre.doi; }
    if (AC.preprint.serverOfVenue(p.journal) && p.type === 'article') p.type = 'misc';
    const venue = p.journal || p.booktitle || p.publisher;
    p.raw = [p.authors.map(a => a.replace(/[{}]/g, '')).join('; '), p.title, venue, p.volume && `vol. ${p.volume}`, p.number && `no. ${p.number}`, p.pages && `pp. ${p.pages}`, p.year, p.isbn && `ISBN ${p.isbn}`, p.doi && `doi:${p.doi}`].filter(Boolean).join(', ');
    p.kind = p.type === 'book' ? 'book' : p.doi || venue ? 'article' : 'unknown';
    p.titleCandidates = [p.title].filter(Boolean);
    return p;
  }

  // ── Writing ───────────────────────────────────────────────────────────────
  // which field in the file holds each concept, and what to call it when it has to be added
  const NAMES = { title: ['title'], authors: ['author'], year: ['year', 'date'], journal: ['journal', 'journaltitle'], booktitle: ['booktitle'], volume: ['volume'], number: ['number', 'issue'], pages: ['pages'], doi: ['doi'], publisher: ['publisher'] };

  /**
   * Original entry + changes.
   * @param changes {field: value} using entry field names (authors is an array); '' removes the field
   * @param opts    {type, protectCaps}
   */
  function writeEntry(e, changes, opts = {}) {
    const B = AC.bibtex, left = Object.assign({}, changes), fields = [];
    const fmt = (f, v) => {
      if (f === 'authors') return `{${v.map(a => B.escapeLatex(a)).join(' and ')}}`;
      if (f === 'pages') return `{${String(v).replace(/\s*-+\s*/g, '--')}}`;
      let t = f === 'doi' ? String(v) : B.escapeLatex(B.cleanText(v));
      if (opts.protectCaps !== false && ['title', 'journal', 'booktitle'].includes(f)) t = B.protectCaps(t);
      return `{${t}}`;
    };
    for (const f of e.fields) {
      const hit = Object.keys(left).find(k => NAMES[k] && NAMES[k].includes(f.name.toLowerCase()));
      if (!hit) { fields.push([f.name, f.raw]); continue; }
      const v = left[hit]; delete left[hit];
      if (v && v.length) fields.push([f.name, fmt(hit, v)]);
    }
    for (const [k, v] of Object.entries(left)) if (NAMES[k] && v && v.length) fields.push([NAMES[k][0], fmt(k, v)]);
    const w = Math.max(0, ...fields.map(([n]) => n.length));
    return `@${opts.type || e.type}{${e.key},\n${fields.map(([n, v]) => `  ${n.padEnd(w)} = ${v}`).join(',\n')}\n}`;
  }

  AC.bibfile = { looksLikeBib, parseBib, toParsed, writeEntry, decodeLatex, splitNames };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
