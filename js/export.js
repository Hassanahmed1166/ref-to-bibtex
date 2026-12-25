/**
 * export.js — formatted references (APA 7, IEEE, Vancouver), RIS and CSL-JSON.
 * Formatted text uses *asterisks* for italics internally; toHtml/toPlain resolve them.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ── Names ─────────────────────────────────────────────────────────────────
  function person(a) {
    if (/^\{.*\}$/.test(a)) return { org: a.replace(/[{}]/g, '') };
    const [family, ...g] = a.split(',');
    return { family: family.trim(), given: g.join(',').trim() };
  }
  /** "Ming-Wei K" -> "M.-W. K." */
  const initials = (given, dot = '.', sep = ' ') => given.split(/\s+/).filter(Boolean).flatMap(w => /^(?:\p{Lu}\.){2,}$/u.test(w) ? w.split('.').filter(Boolean) : [w])
    .map(w => w.split('-').filter(Boolean).map(p => (p.match(/\p{L}/u) || [''])[0].toUpperCase() + dot).join(dot ? '-' : '')).join(sep);
  const people = e => (e.authors || []).filter(a => a !== 'others').map(person);
  const etal = e => (e.authors || []).includes('others');

  const dash = p => String(p || '').replace(/\s*-+\s*/g, '\u2013');
  const star = s => (s ? `*${String(s).replace(/\*/g, '')}*` : '');
  const plainStar = s => String(s || '').replace(/\*/g, '');
  const endStop = s => (/[.?!]$/.test(s) ? s : s + '.');
  const link = e => (e.doi ? `https://doi.org/${e.doi}` : e.url || '');
  const where = e => { const s = AC.preprint.serverOfDoi(e.doi) || AC.preprint.serverOfVenue(e.journal) || (e.arxiv ? { label: 'arXiv' } : null); return s ? s.label : ''; };
  const join = (parts, sep) => parts.filter(Boolean).join(sep);

  // ── Styles ────────────────────────────────────────────────────────────────
  function apa(e) {
    const A = people(e).map(p => p.org || join([p.family, initials(p.given || '')], ', '));
    let auth = A.length > 20 ? `${A.slice(0, 19).join(', ')}, … ${A[A.length - 1]}` : A.length > 1 ? `${A.slice(0, -1).join(', ')}${etal(e) ? ', ' + A[A.length - 1] : ', & ' + A[A.length - 1]}` : A[0] || '';
    if (etal(e)) auth += ', et al.';
    const year = `(${e.year || 'n.d.'}).`, t = plainStar(e.title), pre = AC.preprint.isPreprint(e);
    const head = auth ? `${endStop(auth)} ${year}` : '';
    let body;
    if (e.type === 'book' || e.type === 'phdthesis' || e.type === 'techreport') body = `${endStop(star(t))} ${e.publisher ? endStop(e.publisher) : ''}`;
    else if (pre) body = `${endStop(star(t))} ${endStop(where(e))}`;
    else if (e.type === 'inproceedings' || e.type === 'incollection') body = `${endStop(t)} In ${star(e.booktitle)}${e.pages ? ` (pp. ${dash(e.pages)})` : ''}.${e.publisher ? ' ' + endStop(e.publisher) : ''}`;
    else body = `${endStop(t)} ${e.journal ? endStop(join([star(e.journal), e.volume ? star(e.volume) + (e.number ? `(${e.number})` : '') : '', dash(e.pages)], ', ')) : ''}`;
    return `${head || endStop(t) + ' ' + year} ${head ? body : body.replace(endStop(t), '').trim()} ${link(e)}`.replace(/\s+/g, ' ').trim();
  }

  function ieee(e) {
    const A = people(e).map(p => p.org || join([initials(p.given || ''), p.family], ' '));
    const auth = A.length > 6 || etal(e) ? `${A.slice(0, etal(e) ? 6 : 1).join(', ')} et al.` : A.length > 2 ? `${A.slice(0, -1).join(', ')}, and ${A[A.length - 1]}` : A.join(' and ');
    const t = plainStar(e.title).replace(/\.$/, ''), quoted = `"${t}${/[?!]$/.test(t) ? '' : ','}"`, pp = e.pages ? (/-/.test(e.pages) ? `pp. ${dash(e.pages)}` : `p. ${e.pages}`) : '', doi = e.doi ? `doi: ${e.doi}` : e.url || '';
    let rest;
    if (e.type === 'book') return endStop(join([auth && auth + ',', endStop(star(t)), join([e.publisher, e.year, doi], ', ')], ' '));
    if (AC.preprint.isPreprint(e)) rest = join([where(e), e.year, e.arxiv ? `arXiv:${e.arxiv}` : doi], ', ');
    else if (e.type === 'inproceedings' || e.type === 'incollection') rest = 'in ' + join([star(e.booktitle), e.year, pp, doi], ', ');
    else rest = join([star(e.journal), e.volume && `vol. ${e.volume}`, e.number && `no. ${e.number}`, pp, e.year, doi], ', ');
    return endStop(join([auth && auth + ',', quoted, rest], ' '));
  }

  function vancouver(e) {
    const A = people(e).map(p => p.org || join([p.family, initials(p.given || '', '', '')], ' '));
    const auth = join([A.slice(0, 6).join(', '), A.length > 6 || etal(e) ? 'et al' : ''], ', ');
    const doi = e.doi ? ` doi:${e.doi}` : '', head = auth ? endStop(auth) + ' ' : '', t = endStop(plainStar(e.title));
    if (e.type === 'book') return `${head}${t} ${join([e.publisher, e.year], '; ')}.${doi}`.trim();
    if (AC.preprint.isPreprint(e)) return `${head}${t} ${where(e)} [Preprint]. ${e.year || ''}.${doi}`.trim();
    if (e.type === 'inproceedings' || e.type === 'incollection') return `${head}${t} In: ${endStop(e.booktitle || '')} ${e.year || ''}${e.pages ? `. p. ${e.pages}` : ''}.${doi}`.trim();
    return `${head}${t} ${e.journal ? endStop(e.journal) + ' ' : ''}${e.year || ''}${e.volume ? `;${e.volume}${e.number ? `(${e.number})` : ''}` : ''}${e.pages ? `:${e.pages}` : ''}.${doi}`.trim();
  }

  const STYLES = { apa: { label: 'APA 7', fn: apa }, ieee: { label: 'IEEE', fn: ieee }, vancouver: { label: 'Vancouver', fn: vancouver } };
  const format = (e, style) => (STYLES[style] || STYLES.apa).fn(e);
  const toPlain = s => s.replace(/\*/g, '');
  const toHtml = s => esc(s).replace(/\*([^*]+)\*/g, '<i>$1</i>');

  /** Whole list: APA is alphabetical, IEEE and Vancouver keep the order of the paper. */
  function list(entries, style) {
    const L = entries.map(e => format(e, style));
    if (style === 'apa') return L.sort((a, b) => toPlain(a).localeCompare(toPlain(b)));
    return L.map((s, i) => (style === 'ieee' ? `[${i + 1}] ` : `${i + 1}. `) + s);
  }

  // ── Reference managers ────────────────────────────────────────────────────
  const RIS_TYPE = { article: 'JOUR', inproceedings: 'CPAPER', incollection: 'CHAP', book: 'BOOK', techreport: 'RPRT', phdthesis: 'THES' };
  function ris(items) {
    const one = s => String(s || '').replace(/\s+/g, ' ').trim();
    return items.map(({ entry: e, key }) => {
      const L = [['TY', AC.preprint.isPreprint(e) ? 'UNPB' : RIS_TYPE[e.type] || 'GEN'], ['ID', key]];
      people(e).forEach(p => L.push(['AU', p.org || join([p.family, p.given], ', ')]));
      const [sp, ep] = String(e.pages || '').split(/\s*-+\s*/);
      L.push(['TI', e.title], ['T2', e.journal || e.booktitle], ['PY', e.year], ['VL', e.volume], ['IS', e.number], ['SP', sp], ['EP', ep], ['PB', e.publisher], ['SN', e.isbn], ['DO', e.doi], ['UR', link(e)]);
      return L.filter(([, v]) => v).map(([k, v]) => `${k}  - ${one(v)}`).join('\r\n') + '\r\nER  - ';
    }).join('\r\n\r\n') + '\r\n';
  }
  const CSL_TYPE = { article: 'article-journal', inproceedings: 'paper-conference', incollection: 'chapter', book: 'book', techreport: 'report', phdthesis: 'thesis' };
  function cslJson(items) {
    return JSON.stringify(items.map(({ entry: e, key }) => {
      const o = { id: key, type: AC.preprint.isPreprint(e) ? 'article' : CSL_TYPE[e.type] || 'document', title: e.title,
        author: people(e).map(p => (p.org ? { literal: p.org } : { family: p.family, given: p.given })),
        issued: e.year ? { 'date-parts': [[+e.year]] } : undefined, 'container-title': e.journal || e.booktitle || undefined, volume: e.volume || undefined, issue: e.number || undefined,
        page: e.pages || undefined, publisher: e.publisher || undefined, ISBN: e.isbn || undefined, DOI: e.doi || undefined, URL: link(e) || undefined };
      return o;
    }), null, 2) + '\n';
  }

  AC.exporter = { STYLES, format, list, toPlain, toHtml, ris, cslJson, initials };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
