// Serve the repo root (python -m http.server) and open tests/index.html — results print on the page and in window.__results.
(function () {
  const out = document.getElementById('out'); let pass = 0, fail = 0;
  const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    ok ? pass++ : fail++;
    out.textContent += (ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : `\n   got:  ${JSON.stringify(got)}\n   want: ${JSON.stringify(want)}`) + '\n';
  };
  const P = AC.parseReference, S = AC.splitReferences;

  // splitting
  eq('split bracket', S('[1] A. One, "T1 title here," J, 2000.\n[2] B. Two, "T2 title here," J, 2001.').length, 2);
  eq('split soft-wrapped', S('[1] Hazim Shakhatreh, Ahmad Sawalmeh, "A long\ntitle that wraps," IEEE Access, 7:1-10,\n2019.\n[2] Next one here, "Another title," J, 2020.').length, 2);
  eq('split ignores stray number line', S('1. Smith, J. (2020). Title of a paper. Journal, 1(2), 3-4.\n10 Mbps links are fast in this wrapped line, 5-6.\n2. Doe, K. (2019). Other paper title. Journal, 5, 1-2.').length, 2);
  eq('split blank-line separated', S('Smith, J. (2020). Title of a paper. Journal, 1(2), 3-4.\n\nDoe, K. (2019). Other paper title. Journal, 5, 1-2.').length, 2);
  eq('split un-numbered one per line', S('Smith, J. (2020). Title of a paper here. Journal, 1(2), 3-4.\nDoe, K. (2019). Other paper title here. Journal, 5, 1-2.').length, 2);

  // IEEE quoted
  let r = P('[1] K. He, X. Zhang, S. Ren, and J. Sun, "Deep residual learning for image recognition," in Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR), 2016, pp. 770-778.');
  eq('ieee title', r.title, 'Deep residual learning for image recognition');
  eq('ieee authors', r.authors, ['He, K.', 'Zhang, X.', 'Ren, S.', 'Sun, J.']);
  eq('ieee year/pages', [r.year, r.pages, r.type], ['2016', '770-778', 'inproceedings']);
  r = P('[2] Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015.');
  eq('ieee journal', [r.journal, r.volume, r.number, r.pages, r.year, r.type], ['Nature', '521', '7553', '436-444', '2015', 'article']);
  eq('ieee authors2', r.authors, ['LeCun, Y.', 'Bengio, Y.', 'Hinton, G.']);

  // APA
  r = P('Vaswani, A., Shazeer, N., Parmar, N., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.');
  eq('apa authors', r.authors, ['Vaswani, A.', 'Shazeer, N.', 'Parmar, N.', 'Polosukhin, I.']);
  eq('apa title', r.title, 'Attention is all you need');
  eq('apa year', r.year, '2017');
  r = P('Smith, J. A. (2020). A study of things. Journal of Stuff, 10(2), 100-110. https://doi.org/10.1000/xyz123.');
  eq('apa doi/vol/pages', [r.doi, r.volume, r.number, r.pages, r.journal], ['10.1000/xyz123', '10', '2', '100-110', 'Journal of Stuff']);

  // Harvard single-quote title
  r = P("Goodfellow, I. et al. (2014) 'Generative adversarial nets', Advances in Neural Information Processing Systems, 27.");
  eq('harvard title', r.title, 'Generative adversarial nets');
  eq('harvard authors', r.authors, ['Goodfellow, I.', 'others']);

  // Vancouver
  r = P('1. Smith JA, Jones KB. Neural networks in medicine. Lancet. 2019;393(10):123-130.');
  eq('vancouver authors', r.authors, ['Smith, J. A.', 'Jones, K. B.']);
  eq('vancouver title', r.title, 'Neural networks in medicine');
  eq('vancouver vol/num/pages/year', [r.volume, r.number, r.pages, r.year, r.journal], ['393', '10', '123-130', '2019', 'Lancet']);

  // unquoted with full names + et al
  r = P('[4] Hazim Shakhatreh et al. Unmanned aerial vehicles (UAVs): A survey on civil applications and key research challenges. IEEE Access, 7:48572-48634, 2019.');
  eq('shakhatreh title', r.title, 'Unmanned aerial vehicles (UAVs): A survey on civil applications and key research challenges');
  eq('shakhatreh meta', [r.journal, r.volume, r.pages, r.year], ['IEEE Access', '7', '48572-48634', '2019']);
  eq('shakhatreh authors', r.authors, ['Shakhatreh, Hazim', 'others']);

  // Chicago
  r = P('Smith, John. 2020. "A Study of Things." Journal of Stuff 10 (2): 100-110.');
  eq('chicago title/year', [r.title, r.year], ['A Study of Things', '2020']);

  // DOI-only
  r = P('https://doi.org/10.1038/nature16961');
  eq('doi only', r.doi, '10.1038/nature16961');

  // names
  eq('particles', AC.personToBib('Ludwig van Beethoven'), 'van Beethoven, Ludwig');
  eq('suffix', AC.personToBib('Martin Luther King Jr.'), 'King Jr, Martin Luther');
  eq('org', AC.personToBib('{World Health Organization}'), '{World Health Organization}');

  // bibtex
  const B = AC.bibtex;
  eq('escape', B.entryToBibtex({ type: 'article', authors: ['Doe, J.'], title: 'R&D at 50% of UAV cost', journal: 'J', year: '2020', pages: '1-5' }, 'k').includes('{R\\&D} at 50\\% of {UAV} cost'), true);
  eq('pages en-dash', B.entryToBibtex({ type: 'article', authors: ['Doe, J.'], title: 't', year: '2020', pages: '10-20' }, 'k').includes('pages = {10--20}'), true);
  eq('clean html', B.cleanText('Fish &amp; <i>Chips</i> in H<sub>2</sub>O'), 'Fish & Chips in H2O');
  eq('unique keys', B.uniqueKeys([{ authors: ['A, B'], year: '2020', title: 'Deep nets' }, { authors: ['A, B'], year: '2020', title: 'Deep nets' }]), ['a2020deep', 'a2020deepb']);
  eq('key diacritics', B.makeCiteKey({ authors: ['Müller, K.'], year: '2019', title: 'The Zebra' }), 'muller2019zebra');
  eq('valid type', /^@misc\{/.test(B.entryToBibtex({ type: 'weird', authors: [], title: 't' }, 'k')), true);

  // matching
  const M = AC.match;
  const parsed = P('[2] Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015.');
  const good = { title: 'Deep learning', authors: ['LeCun, Yann', 'Bengio, Yoshua', 'Hinton, Geoffrey'], year: '2015' };
  const wrong = { title: 'Deep learning for tomographic image reconstruction', authors: ['Wang, Ge'], year: '2020' };
  eq('good score high', M.scoreCandidate(parsed, good).score > 0.9, true);
  eq('wrong score low', M.scoreCandidate(parsed, wrong).score < 0.45, true);
  const noTitleParse = { raw: 'He, K., Zhang, X., Ren, S., Sun, J. Deep residual learning for image recognition. CVPR 2016.', title: '', authors: [], year: '2016' };
  eq('raw coverage rescues bad parse', M.scoreCandidate(noTitleParse, { title: 'Deep Residual Learning for Image Recognition', authors: ['He, Kaiming'], year: '2016' }).score > 0.85, true);

  // crossref normaliser
  const c = AC.lookup.crossrefToCand({ type: 'journal-article', title: ['Deep <i>learning</i>'], author: [{ family: 'LeCun', given: 'Yann' }, { name: 'Some Consortium' }], issued: { 'date-parts': [[2015, 5]] }, 'container-title': ['Nature'], volume: '521', issue: '7553', page: '436--444', DOI: '10.1038/NATURE14539' });
  eq('crossref cand', [c.type, c.title, c.authors, c.year, c.pages, c.doi], ['article', 'Deep learning', ['LeCun, Yann', '{Some Consortium}'], '2015', '436-444', '10.1038/nature14539']);

  // a DOI or link on its own line
  const wrapped = 'Smith, J. (2020). Title of a paper here. Journal, 1(2), 3-4.\nhttps://doi.org/10.1000/a1\nDoe, K. (2019). Other paper title here. Journal, 5, 1-2.\nhttps://doi.org/10.1000/b2';
  eq('wrapped DOI line stays with its reference', S(wrapped).map(x => P(x).doi), ['10.1000/a1', '10.1000/b2']);
  eq('wrapped DOI line in a numbered list', S('[1] A. One, "Title one here," J, 2000.\nhttps://doi.org/10.1000/a1\n[2] B. Two, "Title two here," J, 2001.').length, 2);
  eq('list of bare links', S('https://arxiv.org/abs/1512.03385\nhttps://papers.ssrn.com/sol3/papers.cfm?abstract_id=1619930\n10.1038/nature14539\narXiv:1706.03762').map(x => P(x).doi), ['10.48550/arxiv.1512.03385', '10.2139/ssrn.1619930', '10.1038/nature14539', '10.48550/arxiv.1706.03762']);

  eq('blank line inside a numbered reference', S('[1] A. One, "Title one here," in\n\nAdvances in Things, 2000.\n\n[2] B. Two, "Title two here," J, 2001.').length, 2);

  // ── ideas ported from CiteVerify ──
  // reference section inside a whole manuscript + layout clean-up
  const paper = ['Title of paper', 'Abstract', 'We study things.', '1. Introduction', 'Text text text.', 'More text here.', 'And more text.', 'Even more.', 'Still more.', 'Methods follow.', 'Results follow.', 'Discussion.', 'References', '[1] A. Smith, "Hyphen-', 'ated words in titles," J. Stuff, vol. 1, pp. 1-2, 2020.', '12', '[2] B. Jones, "Another paper here," J. Other, 2019, doi:10.1000/abc-', 'def123', 'Acknowledgements', 'Thanks to everyone.'].join('\n');
  const prep = AC.prepareInput(paper);
  eq('section found', prep.foundSection, true);
  eq('section excludes ack', /Thanks/.test(prep.text), false);
  eq('page number dropped', /^12$/m.test(prep.text), false);
  eq('hyphen rejoined', /Hyphenated words/.test(prep.text), true);
  eq('split DOI rejoined', /10\.1000\/abcdef123/.test(prep.text), true);
  eq('split from paper = 2 refs', AC.splitReferences(paper).length, 2);
  eq('bare list unchanged', AC.prepareInput('[1] A. One, "T1 title here," J, 2000.').foundSection, false);

  // ISBN / kind / title hypotheses
  eq('isbn13', AC.extractISBN('Press, 2018. ISBN 978-0-262-03561-3.'), '9780262035613');
  eq('isbn10', AC.extractISBN('ISBN: 0-262-03293-7'), '0262032937');
  eq('isbn none', AC.extractISBN('pp. 1234-5678, 2019'), '');
  r = P('Goodfellow, I., Bengio, Y., & Courville, A. (2016). Deep Learning. MIT Press. ISBN 978-0262035613.');
  eq('book kind', [r.kind, r.type, r.isbn], ['book', 'book', '9780262035613']);
  r = P('[2] Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015.');
  eq('article kind', r.kind, 'article');
  r = P('Akhtar, S., & Scarf, P. (2012). Forecasting test cricket match outcomes in play. International Journal of Forecasting, 28(3), 632-643.');
  eq('hypotheses include real title', r.titleCandidates.some(t => /Forecasting test cricket match outcomes in play/.test(t)), true);

  // subtitle-tolerant title matching
  const M2 = AC.match;
  eq('contains subtitle', M2.containsTitle('Deep learning for image recognition', 'Deep learning for image recognition: a survey of methods'), true);
  eq('short titles never contain', M2.containsTitle('Deep learning', 'Deep learning with python'), false);
  const sub = M2.scoreCandidate(P('[1] A. Author, "Deep learning for image recognition," J. X, 2020.'), { title: 'Deep learning for image recognition: a survey of methods', authors: ['Author, A.'], year: '2020' });
  eq('subtitle variant scores high', sub.score > 0.85 && sub.contained && !sub.exact, true);
  const wrongBook = M2.scoreCandidate(P('Smith, J. (2020). A very specific monograph on sparrows. Press.'), { title: 'Cooking for beginners', authors: ['Lee, K.'], year: '2020', type: 'book' });
  eq('unrelated book low', wrongBook.score < 0.5, true);

  // catalogue + CSL normalisers
  const L = AC.lookup;
  const ol = L.openlibraryToCand({ title: 'Deep Learning', author_name: ['Ian Goodfellow', 'Yoshua Bengio'], first_publish_year: 2016, publisher: ['MIT Press'], isbn: ['9780262035613'], key: '/works/OL1W' });
  eq('openlibrary cand', [ol.type, ol.authors, ol.year, ol.publisher, ol.isbn], ['book', ['Goodfellow, Ian', 'Bengio, Yoshua'], '2016', 'MIT Press', '9780262035613']);
  const gb = L.googlebooksToCand({ volumeInfo: { title: 'Deep Learning', subtitle: 'Adaptive Computation', authors: ['Ian Goodfellow'], publishedDate: '2016-11-10', publisher: 'MIT Press', industryIdentifiers: [{ type: 'ISBN_10', identifier: '0262035618' }, { type: 'ISBN_13', identifier: '9780262035613' }] } });
  eq('googlebooks cand', [gb.title, gb.year, gb.isbn], ['Deep Learning: Adaptive Computation', '2016', '9780262035613']);
  const csl = L.cslToCand({ type: 'article-journal', title: 'A thing', author: [{ family: 'Doe', given: 'Jane' }], issued: { 'date-parts': [[2021]] }, 'container-title': 'Journal Z', volume: '3', page: '1-9', DOI: '10.5555/XYZ' });
  eq('csl cand', [csl.source, csl.type, csl.authors, csl.journal, csl.doi], ['doiresolver', 'article', ['Doe, Jane'], 'Journal Z', '10.5555/xyz']);
  eq('bibtex isbn', AC.bibtex.entryToBibtex({ type: 'book', authors: ['Goodfellow, I.'], title: 'Deep Learning', publisher: 'MIT Press', year: '2016', isbn: '9780262035613' }, 'k').includes('isbn = {9780262035613}'), true);

  // ── PDF / DOCX upload support ──
  const shortPaper = ['Title', 'Abstract text.', '1. Intro', 'Body.', '', 'References', '[1] A. One, "T1 title here," J, 2000.', '[2] B. Two, "T2 title here," J, 2001.'].join('\n');
  eq('short paper: section found', AC.prepareInput(shortPaper).foundSection, true);
  eq('short paper: 2 refs', AC.splitReferences(shortPaper).length, 2);
  eq('bare list headed "References" is left alone', AC.prepareInput('References\n[1] A. One, "T1 title here," J, 2000.\n[2] B. Two, "T2 title here," J, 2001.').foundSection, false);
  const items = [
    { str: 'Hello', transform: [1, 0, 0, 1, 72, 700], width: 30, height: 10 },
    { str: 'world', transform: [1, 0, 0, 1, 106, 700], width: 30, height: 10 },     // same line, gap -> space
    { str: 'next line', transform: [1, 0, 0, 1, 72, 686], width: 40, height: 10 },  // new line
    { str: 'new paragraph', transform: [1, 0, 0, 1, 72, 650], width: 60, height: 10 } // big gap -> blank line
  ];
  eq('pdf items -> lines/paragraphs', AC.files.pageToText(items), 'Hello world\nnext line\n\nnew paragraph');

  // ── preprint servers ──
  const I = t => { const p = AC.preprint.identify(t); return p && [p.server, p.doi]; };
  eq('arxiv new id', I('arXiv:1706.03762v5 [cs.CL]'), ['arxiv', '10.48550/arxiv.1706.03762']);
  eq('arxiv old id', I('arXiv:hep-th/9901001'), ['arxiv', '10.48550/arxiv.hep-th/9901001']);
  eq('arxiv pdf url', I('https://arxiv.org/pdf/1810.04805.pdf'), ['arxiv', '10.48550/arxiv.1810.04805']);
  eq('arxiv doi', I('https://doi.org/10.48550/arXiv.1810.04805'), ['arxiv', '10.48550/arxiv.1810.04805']);
  eq('ssrn url', I('https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2139297'), ['ssrn', '10.2139/ssrn.2139297']);
  eq('ssrn short url', I('Available at SSRN: https://ssrn.com/abstract=2139297'), ['ssrn', '10.2139/ssrn.2139297']);
  eq('ssrn text', I('SSRN Working Paper No. 2139297'), ['ssrn', '10.2139/ssrn.2139297']);
  eq('ssrn doi', I('doi:10.2139/ssrn.2139297.'), ['ssrn', '10.2139/ssrn.2139297']);
  eq('biorxiv url with version', I('https://www.biorxiv.org/content/10.1101/2021.10.04.463034v2.full.pdf'), ['biorxiv', '10.1101/2021.10.04.463034']);
  eq('cold spring harbor journal is not a preprint', I('10.1101/gr.215087.116'), null);
  eq('research square', I('https://www.researchsquare.com/article/rs-100956/v2'), ['researchsquare', '10.21203/rs.3.rs-100956/v2']);
  eq('psyarxiv', I('https://osf.io/preprints/psyarxiv/abc12'), ['osf', '10.31234/osf.io/abc12']);
  eq('journal is not a preprint', I('Nature, 2015. doi:10.1038/nature14539'), null);
  eq('doi with balanced brackets', AC.extractDOI('doi:10.1016/S0140-6736(97)11096-0.'), '10.1016/s0140-6736(97)11096-0');
  eq('doi in brackets', AC.extractDOI('(https://doi.org/10.1038/nature14539)'), '10.1038/nature14539');
  eq('doi strips /full', AC.extractDOI('https://x.org/doi/10.1111/abc.123/full'), '10.1111/abc.123');
  eq('ssrn link becomes the doi', P('Smith, J. (2012). On things. https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2139297').doi, '10.2139/ssrn.2139297');
  eq('pmid', P('LeCun Y. Deep learning. Nature. 2015. PMID: 26017442').pmid, '26017442');
  const pre = { title: 'Deep Residual Learning', authors: ['He, Kaiming', 'Zhang, X.'], year: '2015', doi: '10.48550/arxiv.1512.03385' };
  eq('isPreprint', AC.preprint.isPreprint(pre), true);
  eq('same paper', AC.preprint.samePaper(pre, { title: 'Deep residual learning', authors: ['He, K.'], year: '2016' }), true);
  eq('different author is another paper', AC.preprint.samePaper(pre, { title: 'Deep residual learning', authors: ['Smith, K.'], year: '2016' }), false);
  eq('older paper is not the published version', AC.preprint.samePaper(pre, { title: 'Deep residual learning', authors: ['He, K.'], year: '2009' }), false);

  // ── record normalisers for the new databases ──
  const dc = L.dataciteToCand({ id: '10.48550/arxiv.hep-th/9901001', attributes: { doi: '10.48550/arXiv.hep-th/9901001', titles: [{ title: 'String Junctions' }], creators: [{ name: 'Imamura, Yosuke', familyName: 'Imamura', givenName: 'Yosuke' }], publicationYear: 1999, types: { resourceTypeGeneral: 'Preprint' }, relatedIdentifiers: [{ relationType: 'IsVersionOf', relatedIdentifier: '10.1143/PTP.101.1155', relatedIdentifierType: 'DOI' }] } });
  eq('datacite cand', [dc.preprint, dc.arxiv, dc.publishedDoi, dc.authors, dc.year], [true, 'hep-th/9901001', '10.1143/ptp.101.1155', ['Imamura, Yosuke'], '1999']);
  const ep = L.europepmcToCand({ source: 'MED', pmid: '1', doi: '10.1/X', title: 'Deep learning.', authorList: { author: [{ lastName: 'LeCun', firstName: 'Yann' }] }, journalInfo: { yearOfPublication: 2015, volume: '521', issue: '7553', journal: { title: 'Nature' } }, pageInfo: '436-444', pubTypeList: { pubType: ['Retracted Publication'] }, abstractText: '<h4>Abstract</h4>Text' });
  eq('europepmc cand', [ep.title, ep.authors, ep.journal, ep.pages, ep.retracted], ['Deep learning', ['LeCun, Yann'], 'Nature', '436-444', true]);
  const rt = L.crossrefToCand({ type: 'journal-article', title: ['RETRACTED: Ileal hyperplasia'], author: [], 'updated-by': [{ type: 'retraction' }] });
  eq('crossref retraction', [rt.title, rt.retracted], ['Ileal hyperplasia', true]);
  eq('correction is not a retraction', L.crossrefToCand({ type: 'journal-article', title: ['A'], 'updated-by': [{ type: 'correction' }] }).retracted, false);
  const oaw = L.openalexToCand({ title: 'T', type: 'article', abstract_inverted_index: { Deep: [0], nets: [1, 3], beat: [2] }, open_access: { oa_url: 'https://x.org/a.pdf' }, authorships: [] });
  eq('openalex abstract + free link', [oaw.abstract, oaw.oaUrl], ['Deep nets beat nets', 'https://x.org/a.pdf']);
  const keepFlag = { retracted: false, title: 'x' }; L.mergeInto(keepFlag, { retracted: true });
  eq('retraction survives merging two records', keepFlag.retracted, true);

  // ── .bib input ──
  const F = AC.bibfile;
  const BIB = `% my library
@string{nat = "Nature"}
@article{lecun_dl,
  author  = {LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  title   = "{Deep} learning",
  journal = nat,
  year    = 2014,
  month   = may,
  pages   = {436--444},
  file    = {:C\\:/pdf/a{b}.pdf:PDF}
}
@inproceedings(muller19, author={M{\\"u}ller, J{\\'o}zef and {World Health Organization} and van der Berg, Ana}, title={R\\&D of {UAV}s}, booktitle={Proc. of Things}, year={2019})
@comment{ignore @article{x, title={no}}}
@misc{vas, title={Attention Is All You Need}, author={Ashish Vaswani and others}, eprint={1706.03762}, archivePrefix={arXiv}, year={2017}}`;
  const pb = F.parseBib(BIB);
  eq('bib detected', [F.looksLikeBib(BIB), F.looksLikeBib('[1] A. One, "T," J, 2000. mail me@x.org')], [true, false]);
  eq('bib entries', [pb.entries.map(e => e.key), pb.errors], [['lecun_dl', 'muller19', 'vas'], []]);
  const b1 = F.toParsed(pb.entries[0]), b2 = F.toParsed(pb.entries[1]), b3 = F.toParsed(pb.entries[2]);
  eq('bib @string + bare year', [b1.journal, b1.year, b1.title, b1.pages], ['Nature', '2014', 'Deep learning', '436-444']);
  eq('bib accents, org, particle', b2.authors, ['Müller, Józef', '{World Health Organization}', 'van der Berg, Ana']);
  eq('bib title decode', b2.title, 'R&D of UAVs');
  eq('bib eprint', [b3.arxiv, b3.doi, b3.authors], ['1706.03762', '10.48550/arxiv.1706.03762', ['Vaswani, Ashish', 'others']]);
  const w1 = F.writeEntry(pb.entries[0], { year: '2015', doi: '10.1038/nature14539' });
  eq('bib write: key, fix, addition', [/^@article\{lecun_dl,/.test(w1), /year\s+= \{2015\}/.test(w1), /doi\s+= \{10\.1038\/nature14539\}/.test(w1)], [true, true, true]);
  eq('bib write: untouched fields byte-identical', ['"{Deep} learning"', '= nat,', '= may,', '{:C\\:/pdf/a{b}.pdf:PDF}'].every(x => w1.includes(x)), true);
  eq('bib round trip', F.parseBib(w1).entries[0].fields.map(f => f.name), ['author', 'title', 'journal', 'year', 'month', 'pages', 'file', 'doi']);
  const broken = F.parseBib('@article{a, title={never closed\n\n@book{b, title={Fine}, year=2000}');
  eq('bib: one broken entry does not lose the next', [broken.entries.map(e => e.key).includes('b'), broken.errors.length], [true, 1]);

  eq('bib: unreadable entry is kept verbatim', broken.skipped.includes('never closed'), true);
  eq('bib: comments stay with their entry', [F.parseBib('% top note\n@article{a, year=2000}\n\n% about b\n@book{b, year=2001}').entries.map(e => e.lead), pb.preamble.startsWith('% my library')], [['% top note', '% about b'], true]);

  // ── what is wrong ──
  const D = AC.diff, fields = (p, e) => D.compare(p, e).map(x => x.field + ':' + x.kind);
  const recN = { type: 'article', title: 'Deep learning', authors: ['LeCun, Yann', 'Bengio, Yoshua', 'Hinton, Geoffrey'], year: '2015', journal: 'Nature', booktitle: '', volume: '521', number: '7553', pages: '436-444', doi: '10.1038/nature14539' };
  const right = 'Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015. doi:10.1038/nature14539';
  eq('correct reference has no issues', fields(P(right), recN), []);
  eq('wrong year and volume', fields(P(right.replace('2015', '2013').replace('521', '512')), recN), ['year:differs', 'volume:differs']);
  eq('misspelt author', fields(P(right.replace('Bengio', 'Benjio')), recN), ['authors:differs']);
  eq('left-out author', D.compare(P(right.replace('Y. Bengio, and ', 'and ')), recN).map(x => x.note), ['Left out: Bengio']);
  eq('et al. is not a left-out author', fields(P('Y. LeCun et al., "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015. doi:10.1038/nature14539'), recN), []);
  eq('missing doi', fields(P(right.replace(' doi:10.1038/nature14539', '')), recN), ['doi:missing']);
  eq('wrong journal', fields(P(right.replace('Nature', 'Science')), recN), ['venue:differs']);
  eq('abbreviated journal is fine', D.sameVenue('IEEE Trans. Veh. Technol.', 'IEEE Transactions on Vehicular Technology'), true);
  eq('natl acad sci', D.sameVenue('Proc. Natl. Acad. Sci.', 'Proceedings of the National Academy of Sciences'), true);
  eq('conference acronym', D.sameVenue('CVPR', '2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)'), true);
  eq('long conference abbreviation', D.sameVenue('Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR)', '2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)'), true);
  eq('different ieee transactions', D.sameVenue('IEEE Trans. Veh. Technol.', 'IEEE Transactions on Neural Networks'), false);
  eq('short page range', D.samePages('436-44', '436-444'), true);
  eq('keep mine', [D.finalEntry(P(right.replace('2015', '2013')), recN, { year: true }).year, D.finalEntry(P(right.replace('2015', '2013')), recN, {}).year], ['2013', '2015']);
  eq('bib changes', D.bibChanges(b1, recN, D.compare(b1, recN)), { year: '2015', volume: '521', number: '7553', doi: '10.1038/nature14539' });

  // ── formatted references ──
  const X = AC.exporter, plain = (e, st) => X.toPlain(X.format(e, st));
  eq('ieee', plain(recN, 'ieee'), 'Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436–444, 2015, doi: 10.1038/nature14539.');
  eq('apa', plain(recN, 'apa'), 'LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539');
  eq('vancouver', plain(recN, 'vancouver'), 'LeCun Y, Bengio Y, Hinton G. Deep learning. Nature. 2015;521(7553):436-444. doi:10.1038/nature14539');
  const arx = { type: 'misc', title: 'Attention Is All You Need', authors: ['Vaswani, Ashish'], year: '2017', doi: '10.48550/arxiv.1706.03762', arxiv: '1706.03762', journal: 'arXiv' };
  eq('apa preprint', plain(arx, 'apa'), 'Vaswani, A. (2017). Attention Is All You Need. arXiv. https://doi.org/10.48550/arxiv.1706.03762');
  eq('ieee preprint', plain(arx, 'ieee'), 'A. Vaswani, "Attention Is All You Need," arXiv, 2017, arXiv:1706.03762.');
  const conf = { type: 'inproceedings', title: 'Deep Residual Learning', authors: ['He, Kaiming', 'Zhang, X.'], year: '2016', booktitle: 'CVPR', pages: '770-778', publisher: 'IEEE', doi: '' };
  eq('apa conference', plain(conf, 'apa'), 'He, K., & Zhang, X. (2016). Deep Residual Learning. In CVPR (pp. 770–778). IEEE.');
  eq('ieee conference', plain(conf, 'ieee'), 'K. He and X. Zhang, "Deep Residual Learning," in CVPR, 2016, pp. 770–778.');
  eq('no authors', plain({ type: 'article', title: 'Untitled report', authors: [], year: '2001', journal: 'J' }, 'apa'), 'Untitled report. (2001). J.');
  eq('hyphenated initials', X.initials('Ming-Wei K'), 'M.-W. K.');
  eq('html escapes', X.toHtml(X.format(Object.assign({}, recN, { title: '<img src=x onerror=1>' }), 'apa')).includes('<img'), false);
  const risT = X.ris([{ entry: recN, key: 'k1' }]);
  eq('ris', ['TY  - JOUR', 'AU  - LeCun, Yann', 'SP  - 436', 'EP  - 444', 'DO  - 10.1038/nature14539', 'ER  - '].every(t => risT.includes(t)), true);
  const csl0 = JSON.parse(X.cslJson([{ entry: recN, key: 'k1' }]))[0];
  eq('csl-json', [csl0.id, csl0.type, csl0.author[0].family, csl0.issued['date-parts'][0][0], csl0.DOI], ['k1', 'article-journal', 'LeCun', 2015, '10.1038/nature14539']);

  // ── in-text citations ──
  const C = AC.citations, nums = t => C.numericCitations(t).map(c => c.n);
  eq('numeric groups', nums('as in [1], [3, 5] and [7-9]'), [1, 3, 5, 7, 8, 9]);
  eq('range across brackets', nums('see [2]-[5]').sort(), [2, 3, 4, 5]);
  eq('page locator', nums('see [12, p. 40]'), [12]);
  eq('intervals and indexing are not citations', nums('x in [0, 1], a[3], [2019]'), []);
  const filler = 'This paper studies how reference lists go wrong in practice and why nobody notices until review. '.repeat(3);
  const refsN = [1, 2, 3, 5].map(n => ({ raw: `[${n}] A. Author${n}, "Title ${n} goes here," J, 2000.`, parsed: P(`[${n}] A. Author${n}, "Title ${n} goes here," J, 2000.`) }));
  const cn = C.check(filler + 'First we use [2]. Then we rely on [1], [2] and later on [7]. Finally [5].', refsN);
  eq('numeric check', [cn.mode, cn.uncited, cn.missing.map(m => m.label), cn.gaps, cn.perRef.map(p => p.count), cn.outOfOrder && cn.outOfOrder.label], ['numeric', [2], ['[7]'], [4], [1, 2, 0, 1], '[1]']);
  eq('context sentence', cn.perRef[3].contexts, ['Finally [5].']);
  const superscript = C.check(filler + 'Networks work well.12 They are deep.3', refsN);
  eq('superscripts: says it cannot check', [superscript.mode, superscript.uncited, /superscript/.test(superscript.note)], ['none', [], true]);
  eq('no body: nothing claimed', C.check('', refsN).hasBody, false);
  const ayRefs = ['Smith, J., & Lee, K. (2019). A study of birds. J. Birds, 1, 1-2.', 'van der Berg, A. (2020a). First thing here. J. Things, 2, 3-4.', 'Garcia, M. (2015). Never cited at all. J. X, 1, 1-9.', 'World Health Organization. (2020). A global report. WHO Press.'].map(raw => ({ raw, parsed: P(raw) }));
  const ca = C.check(filler + 'Birds fly (Smith & Lee, 2019; see van der Berg, 2020a). Smith and Lee (2018) disagree. Others agree (Doe et al., 2021), as noted in (May 2020) and Table 3 (2019). The World Health Organization (2020) reports this.', ayRefs);
  eq('author-year check', [ca.mode, ca.uncited, ca.missing.map(m => m.label), ca.yearMismatch.map(m => m.label + '/' + m.listed)], ['author-year', [2], ['Doe (2021)'], ['Smith (2018)/2019']]);

  // ── list-level analysis ──
  const E1 = { title: 'Deep Residual Learning for Image Recognition', authors: ['He, K.'], year: '2015', doi: '10.48550/arxiv.1512.03385' }, E2 = { title: 'Deep residual learning for image recognition', authors: ['He, Kaiming'], year: '2016', doi: '10.1109/cvpr.2016.90', journal: 'CVPR' }, E3 = { title: 'Something else entirely here', authors: ['He, K.'], year: '2016', doi: '' };
  eq('duplicates', AC.analysis.duplicates([E1, E3, E2]), [{ items: [0, 2], why: 'preprint and published version of one paper' }]);
  eq('no false duplicates', AC.analysis.duplicates([E3, E2]), []);
  const stt = AC.analysis.statistics([{ entry: E1 }, { entry: E2 }, { entry: E3 }], ['He'], 2026);
  eq('statistics', [stt.n, stt.withDoi, stt.preprints, stt.medianAge, stt.selfPct, stt.recent], [3, 2, 1, 10, 100, 0]);

  // ── saved sessions ──
  const Z = AC.session;
  const good1 = { v: 1, text: 'x', items: [{ raw: '[1] A', parsed: P('[1] A. One, "T1 title here," J, 2000.'), result: { status: 'verified', score: 0.9, source: 'crossref', entry: recN, candidates: [], flags: [{ level: 'warn', text: 'hi' }], issues: [], evidence: ['crossref'], published: null }, decision: 'accept', override: null, keep: { year: true } }] };
  const rs = Z.restore(JSON.parse(JSON.stringify(good1)));
  eq('session round trip', [rs.items.length, rs.items[0].decision, rs.items[0].result.status, rs.items[0].keep.year], [1, 'accept', 'verified', true]);
  const evil = Z.restore({ v: 1, text: 5, items: [{ raw: 3, parsed: { authors: 'x', title: { a: 1 } }, result: { status: '"><script>', score: 'NaN', flags: [{ level: '" onload="x', text: 7 }], entry: { url: 'javascript:alert(1)', oaUrl: 'javascript:1' }, source: 'constructor', evidence: ['"><b>'] }, decision: 'hack' }] });
  eq('session import is sanitised', [evil.items[0].decision, evil.items[0].result, Array.isArray(evil.items[0].parsed.authors), typeof evil.items[0].parsed.title], ['auto', null, true, 'string']);
  let threw = ''; try { Z.restore({ hello: 1 }); } catch (e) { threw = e.message; }
  eq('session rejects other json', /session/i.test(threw), true);

  out.textContent += `\n${pass} passed, ${fail} failed\n`;
  window.__results = { pass, fail };
})();
