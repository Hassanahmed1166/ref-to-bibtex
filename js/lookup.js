/**
 * lookup.js — clients for Crossref, OpenAlex, DataCite, Europe PMC, Semantic
 * Scholar and the book catalogues, the resolver that picks the best-matching
 * record for one reference, and the preprint -> published-version check.
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};

  const config = AC.config = Object.assign({
    mailto: '', openalexKey: '',                                   // optional: puts requests in the "polite" pool of Crossref/OpenAlex
    providers: { crossref: true, openalex: true, europepmc: true, datacite: true, semantic: true, books: true },
    concurrency: 3,
    strictness: 'normal'                          // lenient | normal | strict
  }, AC.config);

  const THRESHOLDS = { lenient: { ok: 0.68, review: 0.42 }, normal: { ok: 0.75, review: 0.5 }, strict: { ok: 0.85, review: 0.6 } };
  const thresholds = () => THRESHOLDS[config.strictness] || THRESHOLDS.normal;

  // Circuit breaker: after 3 straight failures a host is skipped for a minute instead of slowing every reference.
  const health = {};
  const HOST_OF = { crossref: 'api.crossref.org', openalex: 'api.openalex.org', semantic: 'api.semanticscholar.org', books: 'openlibrary.org', europepmc: 'www.ebi.ac.uk', datacite: 'api.datacite.org' };
  const tripped = host => health[host] && health[host].fails >= 3 && Date.now() - health[host].at < 60000;
  function record(host, ok) { const h = health[host] || (health[host] = { fails: 0, at: 0 }); if (ok) h.fails = 0; else { h.fails++; h.at = Date.now(); } }

  // ── HTTP with timeout, retry/back-off, per-host spacing and a cache ──────
  const cache = new Map();
  const lanes = {};
  /**
   * What each service allows. Crossref (Dec 2025): anonymous 1 search/s and 5 lookups/s, one at a time;
   * with a contact e-mail 3 searches/s and 10 lookups/s, three at a time.
   */
  function limits(host, url) {
    if (host === 'api.crossref.org') {
      const search = url.includes('/works?');
      return config.mailto ? { gap: search ? 340 : 110, conc: 3 } : { gap: search ? 1050 : 210, conc: 1 };
    }
    return { gap: { 'api.semanticscholar.org': 1100, 'openlibrary.org': 150, 'www.googleapis.com': 150 }[host] || 110, conc: 4 };
  }
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });

  /** Waits for a free slot on this host (first come, first served). Returns the function that gives the slot back. */
  async function slot(host, url, signal) {
    const L = lanes[host] || (lanes[host] = { active: 0, next: 0, tail: Promise.resolve(), wake: null });
    const mine = L.tail.then(async () => {
      const { gap, conc } = limits(host, url);
      while (L.active >= conc && !signal?.aborted) await new Promise(r => { L.wake = r; });
      const wait = L.next - Date.now();
      if (wait > 0) await sleep(wait, signal);
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      L.active++; L.next = Date.now() + gap;
    });
    L.tail = mine.catch(() => {});
    await mine;
    return () => { L.active--; if (L.wake) { L.wake(); L.wake = null; } };
  }

  /** @returns {{ok:boolean, status:number, data:any, error:string}} — never throws except on abort */
  async function http(url, signal, { timeout = 12000, retries = 2, accept = 'application/json', breaker = '' } = {}) {
    const ckey = accept + url;
    if (cache.has(ckey)) return cache.get(ckey);
    const host = new URL(url).host, circuit = breaker || host;
    let last = { ok: false, status: 0, data: null, error: 'network' };
    for (let attempt = 0; attempt <= retries; attempt++) {
      const release = await slot(host, url, signal);
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeout);
      const onAbort = () => ctl.abort();
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        const res = await fetch(url, { signal: ctl.signal, headers: { Accept: accept } });
        if (res.ok) {
          const out = { ok: true, status: res.status, data: await res.json(), error: '' };
          cache.set(ckey, out); record(circuit, true);
          return out;
        }
        last = { ok: false, status: res.status, data: null, error: res.status === 404 ? 'not-found' : res.status === 429 ? 'rate-limited' : `http-${res.status}` };
        if (res.status === 404 || (res.status >= 400 && res.status < 500 && res.status !== 429)) return last;
      } catch (e) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        last = { ok: false, status: 0, data: null, error: ctl.signal.aborted ? 'timeout' : 'network' };
      } finally {
        clearTimeout(timer); release();
        signal?.removeEventListener('abort', onAbort);
      }
      if (attempt < retries) await sleep(1200 * 2 ** attempt, signal);
    }
    if (last.error !== 'not-found') record(circuit, false);
    return last;
  }

  // ── Normalising provider records ──────────────────────────────────────────
  const clean = AC.bibtex.cleanText;
  const yr = v => (v == null ? '' : String(v));
  const baseCand = (source) => ({ source, retracted: false, preprint: false, publishedDoi: '', abstract: '', oaUrl: '', pmid: '', isbn: '', type: 'misc', authors: [], title: '', journal: '', booktitle: '', publisher: '', year: '', volume: '', number: '', pages: '', address: '', editor: '', note: '', doi: '', arxiv: '', url: '' });

  // Publishers prefix the title of a withdrawn paper; that must raise the flag, not spoil the match.
  const RETRACTED_TITLE = /^\s*(?:\[?(?:RETRACTED|WITHDRAWN|REMOVED)(?: ARTICLE| PAPER| CHAPTER)?\]?\s*[:.\-]?\s+)/;
  function markRetracted(c) {
    if (RETRACTED_TITLE.test(c.title)) { c.title = c.title.replace(RETRACTED_TITLE, ''); c.retracted = true; }
    return c;
  }
  const cleanAbstract = s => clean(String(s || '').replace(/<jats:title>[^<]*<\/jats:title>/gi, ' ').replace(/<\/(?:jats:)?p>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/^abstract[:.\s]+/i, '').slice(0, 4000);

  function crossrefToCand(item) {
    const TYPE = { 'journal-article': 'article', book: 'book', 'book-chapter': 'incollection', 'proceedings-article': 'inproceedings', monograph: 'book', 'edited-book': 'book', 'reference-book': 'book', report: 'techreport', dissertation: 'phdthesis', 'posted-content': 'misc' };
    const c = baseCand('crossref');
    const container = clean(item['container-title']?.[0] || '');
    c.type = TYPE[item.type] || (item.volume || item.issue ? 'article' : 'misc');
    const person = a => a.family ? `${clean(a.family)}, ${clean(a.given || '')}`.replace(/, $/, '') : a.name ? `{${clean(a.name)}}` : clean(a.given || '');
    c.authors = (item.author || []).map(person).filter(Boolean);
    c.editor = (item.editor || []).map(person).join(' and ');
    c.title = clean([item.title?.[0], item.subtitle?.[0]].filter(Boolean).join(': ').replace(/^(.+): \1$/, '$1'));
    const issued = item.issued || item.published || item['published-print'] || item['published-online'];
    c.year = yr(issued?.['date-parts']?.[0]?.[0]);
    if (c.type === 'article') c.journal = container;
    else if (c.type === 'inproceedings' || c.type === 'incollection') c.booktitle = container || clean(item.event?.name || '');
    else if (container) c.journal = container;
    c.publisher = clean(item.publisher || '');
    c.volume = item.volume || ''; c.number = item.issue || ''; c.pages = (item.page || '').replace(/--?/g, '-');
    c.doi = (item.DOI || '').toLowerCase();
    c.preprint = item.type === 'posted-content' && (!item.subtype || item.subtype === 'preprint');
    c.retracted = (item['updated-by'] || []).some(u => /retract|withdraw|removal/i.test(u.type || ''));
    c.publishedDoi = ((item.relation?.['is-preprint-of'] || []).find(r => r['id-type'] === 'doi') || {}).id?.toLowerCase() || '';
    c.abstract = cleanAbstract(item.abstract);
    return markRetracted(c);
  }

  function splitName(display) {
    return AC.personToBib(clean(display));
  }
  function openalexToCand(w) {
    const TYPE = { article: 'article', 'journal-article': 'article', book: 'book', 'book-chapter': 'incollection', 'proceedings-article': 'inproceedings', report: 'techreport', dissertation: 'phdthesis', preprint: 'misc' };
    const c = baseCand('openalex');
    const src = w.primary_location?.source;
    const srcName = clean(src?.display_name || '');
    c.type = TYPE[w.type] || (src?.type === 'journal' ? 'article' : src?.type === 'conference' ? 'inproceedings' : 'misc');
    if (w.type === 'article' && src?.type === 'conference') c.type = 'inproceedings';
    if (w.type === 'article' && src?.type === 'repository') c.type = 'misc';
    c.authors = (w.authorships || []).map(a => splitName(a.author?.display_name || '')).filter(Boolean);
    c.title = clean(w.title || w.display_name || '');
    c.year = yr(w.publication_year);
    if (c.type === 'article' || (c.type === 'misc' && srcName)) c.journal = srcName; else c.booktitle = srcName;
    c.publisher = clean(src?.host_organization_name || '');
    c.volume = w.biblio?.volume || ''; c.number = w.biblio?.issue || '';
    c.pages = [w.biblio?.first_page, w.biblio?.last_page].filter(Boolean).join('-');
    c.doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
    c.retracted = !!w.is_retracted;
    c.preprint = w.type === 'preprint' || src?.type === 'repository' && !c.volume;
    c.oaUrl = w.open_access?.oa_url || w.best_oa_location?.pdf_url || '';
    if (w.abstract_inverted_index) {
      const words = [];
      for (const [word, at] of Object.entries(w.abstract_inverted_index)) for (const i of at) words[i] = word;
      c.abstract = cleanAbstract(words.join(' '));
    }
    return markRetracted(c);
  }

  function semanticToCand(p) {
    const c = baseCand('semantic');
    const t = p.publicationTypes || [];
    const venue = clean(p.journal?.name || p.venue || p.publicationVenue?.name || '');
    if (t.includes('JournalArticle')) c.type = 'article';
    else if (t.includes('Conference')) c.type = 'inproceedings';
    else if (t.includes('Book')) c.type = 'book';
    else if (t.includes('BookSection')) c.type = 'incollection';
    else if (p.journal?.name) c.type = 'article';
    else if (/conference|proceedings|workshop|symposium/i.test(venue)) c.type = 'inproceedings';
    else c.type = 'misc';
    c.authors = (p.authors || []).map(a => splitName(a.name || '')).filter(Boolean);
    c.title = clean(p.title || '');
    c.year = yr(p.year);
    if (c.type === 'article' || c.type === 'misc') c.journal = venue; else c.booktitle = venue;
    c.volume = p.journal?.volume || ''; c.pages = (p.journal?.pages || '').replace(/--?/g, '-');
    c.doi = (p.externalIds?.DOI || '').toLowerCase();
    c.arxiv = p.externalIds?.ArXiv || '';
    return c;
  }

  /** DataCite: arXiv, Zenodo, institutional repositories, datasets, theses. */
  function dataciteToCand(d) {
    const a = d.attributes || {}, c = baseCand('datacite'), kind = a.types?.resourceTypeGeneral || '';
    c.type = { JournalArticle: 'article', ConferencePaper: 'inproceedings', Book: 'book', BookChapter: 'incollection', Dissertation: 'phdthesis', Report: 'techreport' }[kind] || 'misc';
    c.title = clean((a.titles || []).find(t => !t.titleType)?.title || a.titles?.[0]?.title || '');
    c.authors = (a.creators || []).map(p => p.familyName ? `${clean(p.familyName)}, ${clean(p.givenName || '')}`.replace(/, $/, '') : p.nameType === 'Organizational' ? `{${clean(p.name)}}` : splitName(p.name || '')).filter(Boolean);
    c.year = yr(a.publicationYear);
    c.doi = (a.doi || d.id || '').toLowerCase();
    const sv = AC.preprint.serverOfDoi(c.doi), pub = typeof a.publisher === 'object' ? a.publisher?.name : a.publisher;
    c.preprint = !!sv || kind === 'Preprint';
    if (sv && sv.id === 'arxiv') { c.arxiv = c.doi.replace(/^10\.48550\/arxiv\./, ''); c.journal = 'arXiv'; }
    else if (c.type === 'article') c.journal = clean(a.container?.title || pub || ''); else if (c.type === 'inproceedings' || c.type === 'incollection') c.booktitle = clean(a.container?.title || ''); else c.publisher = clean(pub || '');
    if (c.preprint) c.publishedDoi = ((a.relatedIdentifiers || []).find(r => r.relatedIdentifierType === 'DOI' && /^(IsVersionOf|IsPreprintOf|IsPreviousVersionOf|IsVariantFormOf)$/.test(r.relationType) && !AC.preprint.serverOfDoi(r.relatedIdentifier.toLowerCase())) || {}).relatedIdentifier?.toLowerCase() || '';
    c.abstract = cleanAbstract((a.descriptions || []).find(x => x.descriptionType === 'Abstract')?.description);
    c.url = sv ? '' : a.url || '';
    return c;
  }
  /** Europe PMC: everything in PubMed, PubMed Central and the life-science preprint servers. */
  function europepmcToCand(r) {
    const c = baseCand('europepmc'), j = r.journalInfo || {}, types = [].concat(r.pubTypeList?.pubType || []).join('|');
    c.preprint = r.source === 'PPR' || /preprint/i.test(types);
    c.type = c.preprint ? 'misc' : r.bookOrReportDetails ? 'book' : 'article';
    c.title = clean(r.title || '').replace(/\.$/, '');
    c.authors = (r.authorList?.author || []).map(p => p.lastName ? `${clean(p.lastName)}, ${clean(p.firstName || (p.initials || '').split('').join('. ') + '.')}` : p.collectiveName ? `{${clean(p.collectiveName)}}` : '').filter(Boolean);
    c.year = yr(j.yearOfPublication || r.pubYear);
    c.journal = clean(j.journal?.title || (c.preprint ? r.bookOrReportDetails?.publisher || '' : ''));
    c.volume = j.volume || ''; c.number = j.issue || ''; c.pages = (r.pageInfo || '').replace(/--?/g, '-');
    c.doi = (r.doi || '').toLowerCase(); c.pmid = r.pmid || '';
    c.retracted = /retracted publication/i.test(types);
    c.abstract = cleanAbstract(r.abstractText);
    c.oaUrl = ((r.fullTextUrlList?.fullTextUrl || []).find(u => /^(OA|F)$/.test(u.availabilityCode)) || {}).url || '';
    return markRetracted(c);
  }

  /** doi.org content negotiation (CSL JSON) -> same shape as Crossref. */
  function cslToCand(d) {
    const arr = v => (Array.isArray(v) ? v : v ? [v] : []);
    const c = crossrefToCand({ type: d.type === 'article-journal' ? 'journal-article' : d.type === 'paper-conference' ? 'proceedings-article' : d.type === 'chapter' ? 'book-chapter' : d.type,
      title: arr(d.title), author: d.author, editor: d.editor, issued: d.issued, 'container-title': arr(d['container-title']), volume: d.volume, issue: d.issue, page: d.page, publisher: d.publisher, DOI: d.DOI });
    c.source = 'doiresolver';
    return c;
  }
  function openlibraryToCand(d) {
    const c = baseCand('openlibrary');
    c.type = 'book';
    c.title = clean(d.title || '');
    c.authors = (d.author_name || []).map(splitName).filter(Boolean);
    c.year = yr(d.first_publish_year);
    c.publisher = clean((d.publisher || [])[0] || '');
    c.isbn = (d.isbn || [])[0] || '';
    c.url = d.key ? 'https://openlibrary.org' + d.key : '';
    return c;
  }
  function googlebooksToCand(v) {
    const i = v.volumeInfo || {}, c = baseCand('googlebooks');
    c.type = 'book';
    c.title = clean([i.title, i.subtitle].filter(Boolean).join(': '));
    c.authors = (i.authors || []).map(splitName).filter(Boolean);
    c.year = (i.publishedDate || '').slice(0, 4);
    c.publisher = clean(i.publisher || '');
    const id = (i.industryIdentifiers || []).find(x => x.type === 'ISBN_13') || (i.industryIdentifiers || [])[0];
    c.isbn = id ? id.identifier : '';
    c.url = i.infoLink || '';
    return c;
  }

  // ── Provider calls (each returns {cands, error}) ─────────────────────────
  const q = encodeURIComponent;
  const mail = () => config.mailto ? `&mailto=${q(config.mailto)}` : '';
  const SS_FIELDS = 'title,authors,year,venue,journal,externalIds,publicationTypes,publicationVenue';
  const CR_SELECT = 'DOI,title,subtitle,author,issued,published,container-title,volume,issue,page,publisher,type,editor,event,updated-by,relation,abstract';

  // OpenAlex: single DOI lookups are free; searches are metered and throttled for anonymous use, so they get their own breaker.
  const OA_SEARCH = 'openalex-search';
  const oaAuth = () => (config.openalexKey ? `&api_key=${q(config.openalexKey)}` : '') + mail();
  const EPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=';
  const epmcWords = s => String(s || '').replace(/["\\()\[\]:]/g, ' ').replace(/\s+/g, ' ').trim();

  const wrap = (res, map) => res.ok ? { cands: map(res.data), error: '', notFound: false } : { cands: [], error: res.status === 404 ? '' : res.error, notFound: res.status === 404 };

  const providers = {
    crossref: {
      label: 'Crossref',
      byDOI: async (doi, s) => wrap(await http(`https://api.crossref.org/works/${q(doi)}${mail().replace('&', '?')}`, s), d => d.message ? [crossrefToCand(d.message)] : []),
      search: async (text, s, kind) => {
        const yr = text.year ? `&filter=from-pub-date:${text.year},until-pub-date:${text.year}` : '';
        const param = kind === 'title' ? `query.title=${q(text.title)}${text.author ? `&query.author=${q(text.author)}` : ''}`
                    : kind === 'year' ? `query.bibliographic=${q((text.title || text.raw).slice(0, 300) + ' ' + text.author)}${yr}`
                    : `query.bibliographic=${q(text.raw.slice(0, 300))}`;
        return wrap(await http(`https://api.crossref.org/works?${param}&rows=5&select=${CR_SELECT}${mail()}`, s), d => (d.message?.items || []).map(crossrefToCand));
      }
    },
    openalex: {
      label: 'OpenAlex',
      byDOI: async (doi, s) => wrap(await http(`https://api.openalex.org/works/doi:${q(doi)}${oaAuth().replace('&', '?')}`, s), d => d.id ? [openalexToCand(d)] : []),
      search: async (text, s, kind) => {
        if (tripped(OA_SEARCH)) return { cands: [], error: 'rate-limited' };
        return wrap(await http(`https://api.openalex.org/works?search=${q(kind === 'raw' ? text.raw.slice(0, 250) : text.title || text.raw.slice(0, 250))}${kind === 'year' && text.year ? `&filter=publication_year:${text.year}` : ''}&per-page=5${oaAuth()}`, s, { retries: 0, breaker: OA_SEARCH }), d => (d.results || []).map(openalexToCand));
      }
    },
    europepmc: {
      label: 'Europe PMC',
      byDOI: async (doi, s) => wrap(await http(`${EPMC}1&query=${q(`DOI:"${doi}"`)}`, s, { retries: 1 }), d => (d.resultList?.result || []).map(europepmcToCand)),
      byPMID: async (id, s) => wrap(await http(`${EPMC}1&query=${q(`EXT_ID:${id} AND SRC:MED`)}`, s, { retries: 1 }), d => (d.resultList?.result || []).map(europepmcToCand)),
      search: async (text, s) => wrap(await http(`${EPMC}5&query=${q(`TITLE:(${epmcWords(text.title)})${text.author ? ` AND AUTH:"${epmcWords(text.author)}"` : ''}`)}`, s, { retries: 1 }), d => (d.resultList?.result || []).map(europepmcToCand))
    },
    datacite: {
      label: 'DataCite (arXiv)',
      byDOI: async (doi, s) => wrap(await http(`https://api.datacite.org/dois/${q(doi)}`, s, { retries: 1 }), d => d.data ? [dataciteToCand(d.data)] : []),
      search: async (text, s) => {
        // any title word + the author, best match first: finds "...nets" when the record says "...networks"
        const w = AC.match.tokens(text.title).filter(x => x.length > 2).slice(0, 10);
        if (!w.length || !text.author) return { cands: [], error: '', skipped: true };
        return wrap(await http(`https://api.datacite.org/dois?query=${q(`creators.familyName:"${text.author.replace(/["\\]/g, '')}" AND titles.title:(${w.join(' OR ')})`)}&page%5Bsize%5D=8&sort=relevance`, s, { retries: 1 }), d => (d.data || []).map(dataciteToCand));
      }
    },
    doiresolver: {
      label: 'DOI resolver',
      byDOI: async (doi, s) => wrap(await http(`https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}`, s, { accept: 'application/vnd.citationstyles.csl+json', retries: 1 }), d => d && d.title ? [cslToCand(d)] : [])
    },
    books: {
      label: 'Open Library / Google Books',
      byISBN: async (isbn, s) => {
        const [ol, gb] = await Promise.all([
          http(`https://openlibrary.org/search.json?isbn=${q(isbn)}&limit=3&fields=title,author_name,first_publish_year,publisher,isbn,key`, s, { retries: 1 }),
          http(`https://www.googleapis.com/books/v1/volumes?q=isbn:${q(isbn)}&maxResults=3`, s, { retries: 1 })]);
        const a = wrap(ol, d => (d.docs || []).map(openlibraryToCand)), b = wrap(gb, d => (d.items || []).map(googlebooksToCand));
        return { cands: a.cands.concat(b.cands), error: a.error && b.error ? a.error : '' };
      },
      search: async (text, s) => {
        const title = text.title || text.raw.slice(0, 120), au = text.author ? `&author=${q(text.author)}` : '';
        const [ol, gb] = await Promise.all([
          http(`https://openlibrary.org/search.json?title=${q(title)}${au}&limit=8&fields=title,author_name,first_publish_year,publisher,isbn,key`, s, { retries: 1 }),
          http(`https://www.googleapis.com/books/v1/volumes?q=${q('intitle:' + title + (text.author ? ' inauthor:' + text.author : ''))}&maxResults=8`, s, { retries: 1 })]);
        const a = wrap(ol, d => (d.docs || []).map(openlibraryToCand)), b = wrap(gb, d => (d.items || []).map(googlebooksToCand));
        return { cands: a.cands.concat(b.cands), error: a.error && b.error ? a.error : '' };
      }
    },
    semantic: {
      label: 'Semantic Scholar',
      byDOI: async (doi, s) => wrap(await http(`https://api.semanticscholar.org/graph/v1/paper/DOI:${q(doi)}?fields=${SS_FIELDS}`, s, { retries: 0, timeout: 7000 }), d => d.paperId ? [semanticToCand(d)] : []),
      byArxiv: async (id, s) => wrap(await http(`https://api.semanticscholar.org/graph/v1/paper/ARXIV:${q(id)}?fields=${SS_FIELDS}`, s, { retries: 0, timeout: 7000 }), d => d.paperId ? [semanticToCand(d)] : []),
      search: async (text, s, kind) => wrap(await http(`https://api.semanticscholar.org/graph/v1/paper/search?query=${q(kind === 'title' ? text.title : text.raw.slice(0, 250))}&limit=5&fields=${SS_FIELDS}`, s, { retries: 0, timeout: 7000 }), d => (d.data || []).map(semanticToCand))
    }
  };

  // ── Resolver ──────────────────────────────────────────────────────────────
  const enabled = () => Object.keys(providers).filter(k => k !== 'doiresolver' && config.providers[k] && !tripped(HOST_OF[k]));

  const isArxivDoi = doi => /^10\.48550\//.test(doi || '');

  /**
   * Resolves one parsed reference.
   * @returns {Promise<{entry, status, score, source, candidates, flags, issues, published, errors, evidence}>}
   *   status: verified | review | notfound | error
   *   issues: field-by-field differences (diff.js); published: newer published version of a preprint, or null
   */
  async function resolveReference(parsed, signal, onStatus = () => {}) {
    const on = enabled(), has = n => on.includes(n);
    const errors = {};
    let answered = 0;                                           // how many calls got a real answer (even "no results")
    const note = (name, r) => { if (r.error) errors[name] = r.error; else if (!r.skipped) answered++; return r.cands; };
    const call = async (n, fn, ...args) => note(providers[n].label, await providers[n][fn](...args, signal));
    const search = async (n, query, kind) => note(providers[n].label, await providers[n].search(query, signal, kind));
    const pool = [];                                            // {id, cand, s, via, sources:Set}
    const add = (cands, via) => {
      for (const c of cands) {
        if (!c.title) continue;
        if (via === 'isbn') c.byIdentifier = true;   // not for DOIs: a DOI pointing at a different paper must not look like a match
        const id = AC.normWord(c.title) + c.year + AC.normWord(AC.familyName(c.authors[0] || '')) + (AC.preprint.isPreprint(c) ? 'pre' : '');
        const ex = pool.find(p => p.id === id);
        if (ex) { ex.sources.add(c.source); mergeInto(ex.cand, c); ex.s = AC.match.scoreCandidate(parsed, ex.cand); continue; }
        pool.push({ id, cand: c, s: AC.match.scoreCandidate(parsed, c), via, sources: new Set([c.source]) });
      }
    };
    const best = () => pool.slice().sort((a, b) => b.s.score - a.s.score)[0];
    const good = () => { const b = best(); return !!b && b.s.score >= thresholds().ok && b.s.year !== 0; };
    const flags = [];
    const fast = ['crossref', 'openalex'].filter(has);
    const hyps = (parsed.titleCandidates && parsed.titleCandidates.length ? parsed.titleCandidates : [parsed.title]).filter(Boolean);
    const q1 = { raw: parsed.raw, title: hyps[0] || '', year: parsed.year, author: parsed.authors[0] && parsed.authors[0] !== 'others' ? AC.familyName(parsed.authors[0]) : '' };
    const searchFast = async (query, kind) => (await Promise.all(fast.map(n => search(n, query, kind)))).forEach(c => add(c, kind));
    const searchBooks = async () => { if (has('books')) add(await search('books', q1), 'books'); };
    const isBook = parsed.kind === 'book';

    // 1 — strongest identifiers first
    let doiRecords = [], doiMissing = false;
    if (parsed.doi) {
      onStatus(parsed.preprint ? `${parsed.preprint.label} preprint — looking up its record…` : 'DOI found — looking it up…');
      const order = isArxivDoi(parsed.doi) ? ['datacite', 'openalex'] : ['crossref', 'openalex'];
      const results = await Promise.all(order.filter(has).map(async n => [n, await providers[n].byDOI(parsed.doi, signal)]));
      results.forEach(([n, r]) => note(providers[n].label, r));
      doiRecords = results.flatMap(([, r]) => r.cands);
      if (!doiRecords.length && results.some(([, r]) => r.notFound)) {   // not a Crossref DOI: try DataCite, then the DOI registry itself
        if (has('datacite') && !isArxivDoi(parsed.doi)) doiRecords = await call('datacite', 'byDOI', parsed.doi);
        if (!doiRecords.length) {
          onStatus('Asking doi.org whether this DOI exists…');
          const r = await providers.doiresolver.byDOI(parsed.doi, signal);
          if (r.cands.length) doiRecords = r.cands; else if (r.notFound) doiMissing = true;
        }
      }
      // OpenAlex may answer an arXiv DOI with the published paper: the cited version comes first
      doiRecords.sort((a, b) => (b.doi === parsed.doi) - (a.doi === parsed.doi));
      add(doiRecords, 'doi');
    }
    // Nothing but an identifier: there is no text to search with, so the identifier alone decides.
    const bare = parsed.doi && !parsed.bib && parsed.raw.replace(/https?:\/\/\S+|\b(?:doi|arxiv|ssrn|biorxiv|medrxiv)\b:?|10\.\d{4,9}\/\S+|\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+\/\d{7}/gi, '').replace(/[\s\W]/g, '').length < 8;
    if (parsed.pmid && has('europepmc')) { onStatus('PubMed id found — looking it up…'); add(await call('europepmc', 'byPMID', parsed.pmid), 'pmid'); }
    if (parsed.isbn && has('books')) { onStatus('ISBN found — checking book catalogues…'); add(await call('books', 'byISBN', parsed.isbn), 'isbn'); }
    if (!bare) {
      // 2 — books and reports go to the book catalogues before the article indexes
      if (!good() && isBook) { onStatus('Searching book catalogues…'); await searchBooks(); }
      // 3 — the article indexes with the raw text
      if (!good()) { onStatus('Searching Crossref and OpenAlex…'); await searchFast(q1, 'raw'); }
      // 4 — title + first author, plus arXiv/repositories and PubMed, which cover much of what the first two miss
      if (!good() && q1.title.length > 8) {
        onStatus('Searching by title, arXiv (DataCite) and PubMed (Europe PMC)…');
        const [, more] = await Promise.all([searchFast(q1, 'title'), Promise.all(['datacite', 'europepmc'].filter(has).map(async n => [n, await search(n, q1)]))]);
        more.forEach(([n, c]) => add(c, n));
      }
      // 5 — second reading of the title, and only that year's publications
      if (!good() && hyps[0]) {
        onStatus('Trying other readings of the title…');
        await Promise.all([hyps[1] && hyps[1].length > 8 ? searchFast(Object.assign({}, q1, { title: hyps[1] }), 'title') : null, parsed.year && has('openalex') ? search('openalex', q1, 'year').then(c => add(c, 'year')) : null]);
      }
      if (!good() && has('semantic')) { onStatus('Trying Semantic Scholar…'); add(await search('semantic', q1, q1.title.length > 8 ? 'title' : 'raw'), 'semantic'); }
      if (!good() && !isBook && (parsed.kind === 'unknown' || !pool.length)) { onStatus('Trying book catalogues…'); await searchBooks(); }
    }

    const rank = p => p.s.score + (p.cand.type !== 'misc' ? 0.01 : 0) + (p.cand.pages || p.cand.volume ? 0.005 : 0) + (parsed.doi && p.cand.doi === parsed.doi ? 0.02 : 0);
    const ranked = pool.slice().sort((a, b) => rank(b) - rank(a));
    let top = ranked[0];
    const th = thresholds();
    const label = n => (providers[n] ? providers[n].label : n);

    let status = 'notfound', entry = parsed, score = 0, source = 'local';
    if (bare && doiRecords.length) {
      const d = doiRecords[0];
      top = pool.find(p => p.cand === d) || pool.find(p => p.cand.doi === d.doi) || top;
      status = 'verified'; score = 1; source = d.source;
      entry = await enrich(top.cand, ranked, parsed, signal, note, on);
      flags.push({ level: 'info', text: 'Resolved from the identifier alone — there was no other text to compare, so check the title yourself.' });
    } else {
      // DOI sanity: it resolved, but to something that is not what was pasted — or does not exist.
      if (parsed.doi) {
        const derived = parsed.preprint && !/\b10\.\d{4,9}\//.test(parsed.raw);      // the user gave a link or id, we built the DOI
        if (doiMissing && derived) flags.push(parsed.preprint.server === 'arxiv' ? { level: 'bad', text: `arXiv has no paper with the id ${parsed.preprint.id}. Check the number — an id that does not exist is a strong sign of a mistyped or invented reference.` }
          : { level: 'warn', text: `No DOI is registered for ${parsed.preprint.label} id ${parsed.preprint.id}. Some ${parsed.preprint.label} papers never get one, so open the link to check that it exists.` });
        else if (doiMissing) flags.push({ level: 'bad', text: `DOI ${parsed.doi} is not registered: neither the databases nor the DOI resolver (doi.org) know it. A DOI that does not exist is a strong sign of a mistyped or invented reference.` });
        else if (!doiRecords.length) {
          if (answered) flags.push({ level: 'warn', text: `DOI ${parsed.doi} was not found in ${on.filter(n => providers[n].byDOI && n !== 'semantic').map(label).join(' / ')}` });
        } else {
          const d = doiRecords[0], ds = AC.match.scoreCandidate(parsed, d);
          if (ds.score < th.review) flags.push({ level: 'bad', text: `The DOI resolves to a different work: "${d.title}" (${d.year}) — it does not match this reference` });
        }
      }
      if (!pool.length && !answered) status = 'error';
      else if (top && top.s.score >= th.review && !(top.s.authors !== null && top.s.authors < 0.5 && !top.s.exact)) {   // similar title but other people: a different paper
        status = top.s.score >= th.ok ? 'verified' : 'review';
        entry = await enrich(top.cand, ranked, parsed, signal, note, on);
        score = top.s.score; source = top.cand.source;
        const s = top.s;
        if (s.title < 0.6) flags.push({ level: 'warn', text: `Title only ${Math.round(s.title * 100)}% similar to your text` });
        if (s.authors !== null && s.authors < 0.5) flags.push({ level: 'warn', text: 'Authors in the database record are mostly absent from your reference' });
        const yearBad = s.year === 0 && top.cand.type !== 'book';
        if (status === 'verified' && (flags.some(f => f.level === 'bad') || yearBad || s.title < 0.6 || s.authors === 0)) status = 'review';
      } else {
        if (top) score = top.s.score;
        // "Not found" is only honest if the main index actually answered.
        if (errors.Crossref) status = 'error';
      }
    }

    // A preprint link answered only with the published paper: keep citing the preprint, and offer the published one.
    let swapped = null;
    if (entry !== parsed && parsed.preprint && entry.doi && entry.doi !== parsed.doi && AC.preprint.isPublished(entry)) {
      swapped = { entry, how: `${label(top.cand.source)} lists it as the published version`, linked: true };
      entry = Object.assign({}, entry, { type: 'misc', doi: parsed.doi, arxiv: parsed.arxiv, journal: parsed.preprint.label, booktitle: '', publisher: '', volume: '', number: '', pages: '', year: parsed.year || '', preprint: true, publishedDoi: entry.doi });
    }

    const matched = status === 'verified' || status === 'review';
    let published = null, issues = [];
    if (matched) {
      // Retraction status, abstract and free full text come from a (free) OpenAlex lookup when we do not have them yet.
      if (entry.doi && has('openalex') && !top.sources.has('openalex')) {
        onStatus('Checking retraction status…');
        const r = await call('openalex', 'byDOI', entry.doi);
        if (r[0] && r[0].doi === entry.doi) { entry.retracted = entry.retracted || r[0].retracted; entry.abstract = entry.abstract || r[0].abstract; entry.oaUrl = entry.oaUrl || r[0].oaUrl; }
        if (r[0]) add(r, 'doi');
      }
      if (AC.preprint.isPreprint(entry)) {
        onStatus('Preprint — looking for a published version…');
        published = swapped || await findPublished(entry, pool.map(p => p.cand), signal, call, has);
        // The user cites a real venue, not the preprint. Confirm it if we can; otherwise keep it and say it is unconfirmed.
        const venue = parsed.journal || parsed.booktitle;
        if (venue && !AC.preprint.serverOfVenue(venue) && !parsed.preprint) {
          const pv = published && (published.entry.journal || published.entry.booktitle);
          if (pv && AC.diff.sameVenue(venue, pv)) { entry = Object.assign({}, published.entry, { arxiv: entry.arxiv, abstract: published.entry.abstract || entry.abstract }); source = entry.source; published = null; }
          else {
            entry.type = parsed.booktitle || /\b(?:advances in neural|conference|proceedings|symposium|workshop|neurips|nips|iclr|icml|cvpr|aaai)\b/i.test(venue) ? 'inproceedings' : 'article';
            entry.journal = entry.type === 'article' ? venue : ''; entry.booktitle = entry.type === 'article' ? '' : venue;
            for (const k of ['volume', 'number', 'pages', 'publisher', 'year']) if (parsed[k]) entry[k] = parsed[k];
            entry.doi = ''; entry.preprint = false; entry.venueUnconfirmed = true;
            flags.push({ level: 'warn', text: `The paper itself is confirmed by its preprint record, but no database confirms the venue you give ("${venue}"). That venue is copied from your text — check it.` });
            if (published) { flags.push({ level: 'info', text: `It also appeared as: ${pv}, ${published.entry.year}${published.entry.doi ? ' (doi:' + published.entry.doi + ')' : ''}` }); published = null; }
          }
        }
      }
      entry.raw = parsed.raw;
      if (entry.retracted) { flags.unshift({ level: 'bad', text: 'This work has been RETRACTED or withdrawn (Crossref / Retraction Watch or OpenAlex). Do not cite it without checking the notice.' }); status = 'review'; }
      if (published && published.entry.retracted) flags.unshift({ level: 'bad', text: 'The published version of this preprint has been RETRACTED or withdrawn.' });
      issues = bare ? [] : AC.diff.compare(parsed, entry);
    } else {
      entry = Object.assign({}, parsed);
      if (status === 'notfound') flags.push({ level: 'warn', text: 'No database record matched this reference. Unverified does not mean fake — it may be a report, web page, thesis or unindexed source. Check it manually.' });
      else flags.push({ level: 'warn', text: (Object.keys(errors).length ? 'Lookup services did not answer (' + Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(', ') + '), so nothing can be concluded about this reference. ' : 'No lookup service could be reached. ') + 'Check your connection and press ↻ to retry.' });
    }
    for (const t of AC.match.redFlags(entry, parsed)) flags.push({ level: 'info', text: t });
    if (status === 'review' || status === 'notfound') for (const [k, v] of Object.entries(errors)) flags.push({ level: 'info', text: `${k} did not respond (${v === 'network' ? 'network error or rate limit' : v}) — results may be incomplete` });

    const candidates = ranked.slice(0, 4).map(p => ({ cand: p.cand, score: p.s.score }));
    if (matched && !candidates.some(c => c.cand === top.cand)) candidates.unshift({ cand: top.cand, score });
    if (matched) candidates.sort((a, b) => (b.cand === top.cand) - (a.cand === top.cand));   // index 0 is always the chosen one
    return { entry, status, score, source, candidates, flags, issues, published, errors, via: top?.via || '', evidence: matched ? [...top.sources] : [] };
  }

  /**
   * Has this preprint been published since? Looks, in order, at the link recorded by the
   * preprint server, at records already found, and at a title + author search.
   * @returns {Promise<{entry, how, linked:boolean}|null>}
   */
  async function findPublished(pre, known, signal, call, has) {
    const P = AC.preprint, ok = c => P.isPublished(c) && P.samePaper(pre, c);
    if (pre.publishedDoi && has('crossref')) {
      const r = await call('crossref', 'byDOI', pre.publishedDoi);
      const hit = (r[0] && !P.isPreprint(r[0]) && r[0]) || known.find(c => c.doi === pre.publishedDoi);
      if (hit) return { entry: hit, how: `linked in the ${P.serverOfDoi(pre.doi)?.label || 'preprint'} record`, linked: true };
    }
    let hit = known.find(ok), how = 'same title and authors';
    if (!hit && pre.title) {
      const q = { raw: pre.title, title: pre.title, year: '', author: AC.familyName((pre.authors || [])[0] || '') };
      for (const n of ['crossref', 'europepmc']) if (!hit && has(n)) hit = (await providers[n].search(q, signal, 'title')).cands.find(ok);
    }
    if (!hit) return null;
    if (hit.doi && hit.source !== 'crossref' && has('crossref')) { const r = await call('crossref', 'byDOI', hit.doi); if (r[0]) { hit = Object.assign({}, hit); mergeInto(hit, r[0]); } }
    return { entry: hit, how, linked: false };
  }

  /** Abstract on demand (Europe PMC has many that Crossref and OpenAlex lack). */
  async function fetchAbstract(entry, signal) {
    if (entry.abstract || !entry.doi) return entry.abstract || '';
    const r = await providers.europepmc.byDOI(entry.doi, signal);
    return (r.cands[0] && r.cands[0].doi === entry.doi && r.cands[0].abstract) || '';
  }

  function mergeInto(a, b) {
    for (const k of Object.keys(b)) if ((a[k] === '' || a[k] == null || (Array.isArray(a[k]) && !a[k].length)) && b[k] && b[k].length !== 0) a[k] = b[k];
    a.retracted = !!(a.retracted || b.retracted);               // any source reporting a retraction wins
  }

  /** Fill gaps (issue, pages, publisher…) from Crossref when the best record came from elsewhere. */
  async function enrich(cand, ranked, parsed, signal, note, on) {
    const out = Object.assign({}, cand, { authors: cand.authors.slice() });
    delete out.byIdentifier;
    for (const p of ranked) if (p.cand !== cand && p.cand.doi && p.cand.doi === cand.doi) mergeInto(out, p.cand);
    if (out.doi && !AC.preprint.isPreprint(out) && cand.source !== 'crossref' && on.includes('crossref') && (!out.pages || !out.number || !out.publisher)) {
      const r = note('Crossref', await providers.crossref.byDOI(out.doi, signal));
      if (r[0] && AC.match.exactTitle(r[0].title, out.title) || (r[0] && AC.match.jaccard(AC.match.tokens(r[0].title), AC.match.tokens(out.title)) > 0.8)) {
        const cr = r[0];
        for (const k of ['pages', 'number', 'volume', 'publisher', 'editor']) if (!out[k] && cr[k]) out[k] = cr[k];
        if (cr.type !== 'misc' && out.type === 'misc') { out.type = cr.type; out.journal = out.journal || cr.journal; out.booktitle = out.booktitle || cr.booktitle; }
      }
    }
    if (!out.arxiv && parsed.arxiv) out.arxiv = parsed.arxiv;
    if (/^10\.48550\/arxiv\./.test(out.doi) && !out.arxiv) out.arxiv = out.doi.replace(/^10\.48550\/arxiv\./, '');
    return out;
  }

  /**
   * Resolve many references with limited concurrency. Results keep input order.
   * callbacks: onUpdate(i, {state, message}), onDone(i, result), onProgress(done,total)
   */
  async function resolveAll(parsedList, signal, cb = {}) {
    const results = new Array(parsedList.length);
    let next = 0, done = 0;
    async function worker() {
      while (next < parsedList.length) {
        const i = next++;
        if (signal?.aborted) return;
        cb.onUpdate?.(i, 'fetching', 'Starting…');
        try {
          results[i] = await resolveReference(parsedList[i], signal, m => cb.onUpdate?.(i, 'fetching', m));
        } catch (e) {
          if (e.name === 'AbortError') return;
          results[i] = { entry: parsedList[i], status: 'error', score: 0, source: 'local', candidates: [], flags: [{ level: 'warn', text: 'Unexpected error: ' + e.message }], errors: {}, via: '', evidence: [], published: null, issues: [] };
        }
        cb.onDone?.(i, results[i]);
        cb.onProgress?.(++done, parsedList.length);
      }
    }
    await Promise.all(Array.from({ length: Math.max(1, Math.min(config.concurrency, parsedList.length)) }, worker));
    return results;
  }

  AC.lookup = { providers, findPublished, fetchAbstract, dataciteToCand, europepmcToCand, mergeInto, cslToCand, openlibraryToCand, googlebooksToCand, resolveReference, resolveAll, thresholds, crossrefToCand, openalexToCand, semanticToCand, clearCache: () => cache.clear() };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
