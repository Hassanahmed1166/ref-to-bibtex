/**
 * citations.js — checks the citations in the body of a paper against its
 * reference list: never-cited references, citations with no entry, numbering
 * problems, and the sentence(s) in which each reference is cited.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};

  // ── Numeric styles: [3], [1, 4], [2-5], [1]-[3], [7, p. 12] ───────────────
  const GROUP = /\[\s*\d{1,3}(?:\s*[,;-]\s*\d{1,3})*\s*(?:,\s*(?:pp?|sec|fig|ch|chap|eq|theorem|thm|table|app)\b[^\]]{0,40})?\]/gi;

  function numericCitations(body) {
    const found = [];                                                        // {n, index, text}
    for (const m of body.matchAll(GROUP)) {
      if (/(?:^|[^A-Za-z])[a-zA-Z]$/.test(body.slice(Math.max(0, m.index - 2), m.index))) continue;     // x[1] is indexing, not a citation
      const inner = m[0].slice(1, -1).replace(/,\s*[a-z].*$/i, '');
      const nums = [];
      for (const part of inner.split(/[,;]/)) {
        const r = part.split('-').map(s => parseInt(s, 10)).filter(n => !isNaN(n));
        if (r.length === 2 && r[1] > r[0] && r[1] - r[0] < 60) for (let n = r[0]; n <= r[1]; n++) nums.push(n); else nums.push(...r);
      }
      if (nums.includes(0)) continue;                                        // an interval such as [0, 1]
      nums.forEach(n => found.push({ n, index: m.index, text: m[0] }));
      // "[1]-[4]": fill in the middle
      const next = /^\s*-\s*\[(\d{1,3})\]/.exec(body.slice(m.index + m[0].length, m.index + m[0].length + 12));
      if (next && nums.length === 1 && +next[1] > nums[0] && +next[1] - nums[0] < 60) for (let n = nums[0] + 1; n < +next[1]; n++) found.push({ n, index: m.index, text: `${m[0]}-[${next[1]}]` });
    }
    return found;
  }

  // ── Author-year styles: (Smith & Lee, 2019; Doe et al., 2020a), Smith (2019) ──
  const NAME = "(?:(?:van|von|de|del|der|den|di|da|dos|la|le|al|el|bin|ten|ter)\\s+){0,2}\\p{Lu}[\\p{L}'-]+";
  const YEAR = '(?:1[89]|20)\\d{2}[a-z]?';
  const MORE = `(?:\\s*,?\\s*(?:and|&)\\s*${NAME}|\\s*,\\s*${NAME}|\\s+\\p{Lu}[\\p{L}'-]+|\\s*,?\\s*\\p{Lu}\\.|\\s*,?\\s*et\\.?\\s+al\\.?)`;
  const IN_PAREN = new RegExp(`(${NAME}${MORE}{0,8})\\s*,?\\s*(${YEAR}(?:\\s*,\\s*${YEAR})*)`, 'gu');
  const NARRATIVE = new RegExp(`(${NAME}${MORE}{0,6})(?:'s?)?\\s*[(\\[](${YEAR}(?:\\s*[,;]\\s*${YEAR})*)\\s*[,)\\]]`, 'gu');
  const NOT_NAMES = new Set('january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec spring summer autumn fall winter table figure fig section sec in since from during until the version windows equation eq appendix chapter by after before as for at on this that these early late mid between accessed retrieved copyright conference proceedings vol volume edition release'.split(' '));

  function authorYearCitations(body) {
    const found = [], seen = new Set();
    const push = (names, years, index, text) => {
      const first = names.trim().replace(/^(?:The|In|See|By|As|While|And|But|Both|Following)\s+(?=\p{Lu})/u, '').split(/\s*(?:,|&|\band\b|\bet\b)\s*/)[0].trim();
      if (!first || NOT_NAMES.has(first.split(/\s+/).pop().toLowerCase()) || NOT_NAMES.has(first.split(/\s+/)[0].toLowerCase())) return;
      for (const y of years.match(new RegExp(YEAR, 'g')) || []) {
        const k = `${first}|${y}|${Math.round(index / 3)}`;
        if (!seen.has(k)) { seen.add(k); found.push({ name: first, year: y, index, text: text.replace(/\s+/g, ' ').trim() }); }
      }
    };
    for (const p of body.matchAll(/\(([^()]{4,600})\)/g)) {
      if (!new RegExp(YEAR).test(p[1])) continue;
      for (const m of p[1].matchAll(IN_PAREN)) push(m[1], m[2], p.index + 1 + m.index, m[0]);
    }
    for (const m of body.matchAll(NARRATIVE)) push(m[1], m[2], m.index, m[0] );
    return found;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  /** The sentence around a position, trimmed to a readable length. */
  function sentenceAt(body, index) {
    const from = Math.max(0, index - 260), to = Math.min(body.length, index + 260);
    const before = body.slice(from, index), after = body.slice(index, to);
    const b = Math.max(...['. ', '? ', '! '].map(s => { let k = before.lastIndexOf(s); while (k > 0 && /(?:\bal|\be\.g|\bi\.e|\bcf|\bFig|\bEq|\b[A-Z])$/.test(before.slice(0, k))) k = before.lastIndexOf(s, k - 1); return k; }));
    const e = after.search(/[.?!](?=\s+(?:[A-Z(]|\d+(?:\.\d+)*\.?\s+[A-Z])|\s*$)/);
    return ((b < 0 && from > 0 ? '…' : '') + before.slice(b < 0 ? 0 : b + 2) + (e < 0 ? after + (to < body.length ? '…' : '') : after.slice(0, e + 1))).replace(/\s+/g, ' ').trim();
  }
  const markerOf = raw => { const m = String(raw).match(/^\s*(?:\[(\d+)\]|(\d{1,3})[.)]\s)/); return m ? +(m[1] || m[2]) : null; };
  const suffixOf = raw => (String(raw).match(/\b(?:1[89]|20)\d{2}([a-z])\b/) || [])[1] || '';

  /**
   * @param body  text of the paper without its reference list
   * @param refs  [{raw, parsed}] in list order; raw still has its [n] marker
   */
  function check(body, refs) {
    const text = String(body || '').replace(/-\n(?=[a-z])/g, '').replace(/\s+/g, ' ').trim();
    const out = { mode: 'none', hasBody: text.length > 200, total: 0, perRef: refs.map(() => ({ count: 0, contexts: [] })), uncited: [], missing: [], yearMismatch: [], gaps: [], duplicateNumbers: [], outOfOrder: null, implied: false, note: '' };
    if (!refs.length) return out;

    const markers = refs.map(r => markerOf(r.raw)), numbered = markers.filter(n => n !== null).length > refs.length / 2;
    if (numbered) {
      const nums = markers.filter(n => n !== null), count = {};
      nums.forEach(n => { count[n] = (count[n] || 0) + 1; });
      out.duplicateNumbers = Object.keys(count).filter(n => count[n] > 1).map(Number);
      const max = Math.max(...nums);
      if (max < 2000) for (let n = 1; n < max; n++) if (!count[n]) out.gaps.push(n);
    }
    if (!out.hasBody) return out;

    const num = numericCitations(text), ay = authorYearCitations(text);
    const byNumber = numbered ? num.length > 0 || ay.length < 3 : num.length >= 3 && num.length >= ay.length;
    const hit = (i, c) => { const p = out.perRef[i]; p.count++; if (p.contexts.length < 4) { const s = sentenceAt(text, c.index); if (!p.contexts.includes(s)) p.contexts.push(s); } };

    if (byNumber) {
      if (!num.length) { out.note = 'No [1]-style citations were found in the text. If the paper uses superscript numbers, they are lost when text is extracted, so this check cannot run.'; return out; }
      out.mode = 'numeric'; out.total = num.length; out.implied = !numbered;
      const at = new Map(); (numbered ? markers : refs.map((_, i) => i + 1)).forEach((n, i) => { if (n !== null && !at.has(n)) at.set(n, i); });
      const missing = new Map(), firstSeen = [];
      for (const c of num) {
        if (at.has(c.n)) { hit(at.get(c.n), c); if (!firstSeen.includes(c.n)) firstSeen.push(c.n); }
        else if (!missing.has(c.n)) missing.set(c.n, { label: `[${c.n}]`, context: sentenceAt(text, c.index) });
      }
      out.missing = [...missing.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
      const k = firstSeen.findIndex((n, i) => i > 0 && n < firstSeen[i - 1]);
      if (k > 0) out.outOfOrder = { label: `[${firstSeen[k]}]`, after: `[${firstSeen[k - 1]}]` };
    } else {
      if (!ay.length) { out.note = 'No citations were recognised in the text, so this check cannot run.'; return out; }
      out.mode = 'author-year'; out.total = ay.length;
      const info = refs.map(r => { const a = (r.parsed.authors || [])[0] || ''; return { fam: AC.normWord(AC.familyName(a)), year: r.parsed.year, suffix: suffixOf(r.parsed.bib ? '' : r.raw) }; });
      const miss = new Map();
      for (const c of ay) {
        const full = AC.normWord(c.name), last = AC.normWord(c.name.split(/\s+/).pop()), y = c.year.slice(0, 4), sfx = c.year.slice(4);
        const names = info.map((f, i) => (f.fam && (f.fam === full || f.fam === last || f.fam.length > 5 && full.startsWith(f.fam)) ? i : -1)).filter(i => i >= 0);
        let same = names.filter(i => info[i].year === y);
        if (sfx && same.some(i => info[i].suffix === sfx)) same = same.filter(i => info[i].suffix === sfx);
        if (same.length) same.forEach(i => hit(i, c));                      // two works by the same author and year without a/b: both count
        else {
          const key = full + c.year;
          if (miss.has(key)) continue;
          miss.set(key, 1);
          const row = { label: `${c.name} (${c.year})`, context: sentenceAt(text, c.index) };
          if (names.length) out.yearMismatch.push(Object.assign(row, { refs: names, listed: [...new Set(names.map(i => info[i].year || 'no year'))].join(', ') })); else out.missing.push(row);
        }
      }
    }
    out.uncited = out.perRef.map((p, i) => (p.count ? -1 : i)).filter(i => i >= 0);
    return out;
  }

  AC.citations = { check, numericCitations, authorYearCitations, sentenceAt, markerOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
