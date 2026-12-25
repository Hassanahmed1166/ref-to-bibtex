/**
 * preprint.js — recognises preprint servers from a DOI, a link or an id, turns
 * them all into a DOI, and decides whether two records are the same work.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};

  const SERVERS = [
    { id: 'arxiv', label: 'arXiv', doi: /^10\.48550\/arxiv\./i, venue: /\barxiv\b/i },
    { id: 'ssrn', label: 'SSRN', doi: /^10\.2139\/ssrn\./i, venue: /\bssrn\b/i },
    // 10.1101 is shared with Cold Spring Harbor journals (10.1101/gr.…), so the suffix has to look like a preprint id
    { id: 'biorxiv', label: 'bioRxiv / medRxiv', doi: /^10\.(?:1101|64898)\/(?:\d{4}\.\d{2}\.\d{2}\.\d+|\d{6})$/i, venue: /\b(?:bio|med)rxiv\b/i },
    { id: 'researchsquare', label: 'Research Square', doi: /^10\.21203\/rs\./i, venue: /\bresearch square\b/i },
    { id: 'preprints', label: 'Preprints.org', doi: /^10\.20944\/preprints/i, venue: /\bpreprints\.org\b/i },
    { id: 'chemrxiv', label: 'ChemRxiv', doi: /^10\.26434\/chemrxiv/i, venue: /\bchemrxiv\b/i },
    { id: 'techrxiv', label: 'TechRxiv', doi: /^10\.36227\/techrxiv/i, venue: /\btechrxiv\b/i },
    { id: 'osf', label: 'OSF Preprints', doi: /^10\.(?:31219|31234|31235|31223|31224|35542)\//i, venue: /\b(?:osf preprints|psyarxiv|socarxiv|edarxiv|eartharxiv|engrxiv)\b/i },
    { id: 'authorea', label: 'Authorea', doi: /^10\.22541\//i, venue: /\bauthorea\b/i }
  ];

  const serverOfDoi = doi => SERVERS.find(s => s.doi.test(doi || '')) || null;
  const serverOfVenue = v => SERVERS.find(s => s.venue.test(v || '')) || null;

  /** Publisher links often carry a version or a view after the DOI: .../10.1101/2021.10.04.463034v2.full.pdf */
  function cleanDoi(doi) {
    let d = String(doi || '').toLowerCase().replace(/[?#].*$/, '').replace(/(?:\.(?:full|abstract|pdf|html|epdf))+$/, '').replace(/\/(?:full|abstract|pdf|epdf|html|meta)$/, '');
    if (/^10\.(?:1101|64898)\//.test(d)) d = d.replace(/v\d+$/, '');
    if (/^10\.48550\/arxiv\./.test(d)) d = d.replace(/v\d+$/, '');
    return d;
  }

  /** @returns {{server, label, id, doi}|null} from any text containing a preprint DOI, URL or id */
  function identify(text) {
    const s = String(text || '');
    const make = (id, num, doi) => ({ server: id, label: SERVERS.find(x => x.id === id).label, id: num, doi: doi.toLowerCase() });
    let m;
    if ((m = s.match(/arxiv(?:\.org)?[:\s\/.]*(?:abs\/|pdf\/|html\/)?(\d{4}\.\d{4,5})(?:v\d+)?/i))) return make('arxiv', m[1], '10.48550/arxiv.' + m[1]);
    if ((m = s.match(/arxiv(?:\.org)?[:\s\/.]*(?:abs\/|pdf\/)?([a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?/i))) return make('arxiv', m[1], '10.48550/arxiv.' + m[1]);
    if ((m = s.match(/ssrn\.com\/\S*?abstract(?:_id)?=(\d{4,9})/i) || s.match(/ssrn\.com\/(?:sol3\/)?abstract[=\/](\d{4,9})/i) || s.match(/\b10\.2139\/ssrn\.(\d{4,9})/i)
        || s.match(/\bssrn\s*(?:abstract|working paper|id|no\.?|scholarly paper)?\s*(?:id|no\.?)?\s*[:#]?\s*(\d{5,9})\b/i))) return make('ssrn', m[1], '10.2139/ssrn.' + m[1]);
    if ((m = s.match(/(?:bio|med)rxiv\.org\/content\/(10\.\d{4,9}\/[\d.]+\d)(?:v\d+)?/i))) return make('biorxiv', m[1], m[1]);
    if ((m = s.match(/researchsquare\.com\/article\/(rs-\d+)(?:\/(v\d+))?/i))) return make('researchsquare', m[1], `10.21203/rs.3.${m[1]}/${m[2] || 'v1'}`);
    if ((m = s.match(/preprints\.org\/manuscript\/(\d{6}\.\d{4})(?:\/(v\d+))?/i))) return make('preprints', m[1], `10.20944/preprints${m[1]}.${m[2] || 'v1'}`);
    if ((m = s.match(/osf\.io\/preprints\/(psyarxiv|socarxiv|osf|edarxiv)\/([a-z0-9]{5,})/i))) {
      const prefix = { psyarxiv: '10.31234', socarxiv: '10.31235', osf: '10.31219', edarxiv: '10.35542' }[m[1].toLowerCase()];
      return make('osf', m[2], `${prefix}/osf.io/${m[2]}`);
    }
    if ((m = s.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/))) {
      const doi = cleanDoi(m[1].replace(/[.,;:)\]}>'"]+$/, '')), sv = serverOfDoi(doi);
      if (sv) return { server: sv.id, label: sv.label, id: doi.split('/').slice(1).join('/'), doi };
    }
    return null;
  }

  /** Is this database record (or parsed entry) a preprint rather than a published version? */
  function isPreprint(e) {
    if (!e) return false;
    if (serverOfDoi(e.doi)) return true;
    if (e.doi) return !!e.preprint;                                   // has a DOI that is not a preprint server's
    return !!(e.preprint || e.arxiv && !(e.booktitle || e.journal && !serverOfVenue(e.journal)) || serverOfVenue(e.journal || e.booktitle));
  }

  /** Same work under another DOI/venue? Title and first author must agree; the published one cannot be much older. */
  function samePaper(pre, pub) {
    const T = AC.match.tokens, exact = AC.match.exactTitle(pre.title, pub.title);
    const title = exact || AC.match.containsTitle(pre.title, pub.title) || AC.match.jaccard(T(pre.title), T(pub.title)) >= 0.8;
    if (!title) return false;
    const fams = e => (e.authors || []).filter(a => a !== 'others').map(a => AC.normWord(AC.familyName(a))).filter(Boolean);
    const A = fams(pre), B = fams(pub);
    if (!A.length || !B.length) return false;
    const n = Math.min(3, A.length, B.length), shared = A.slice(0, n).filter(f => B.includes(f)).length;
    if (A[0] !== B[0] && shared < 2) return false;
    if (pre.year && pub.year) { const d = +pub.year - +pre.year; if (d < -1 || d > 10) return false; }
    return true;
  }
  const isPublished = e => !isPreprint(e) && ['article', 'inproceedings', 'incollection', 'book'].includes(e.type) && !!(e.journal || e.booktitle || e.type === 'book') && !serverOfVenue(e.journal || e.booktitle);

  AC.preprint = { SERVERS, serverOfDoi, serverOfVenue, cleanDoi, identify, isPreprint, isPublished, samePaper };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
