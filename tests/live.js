// Real references against the real databases. Results depend on those services, so this is run by hand:
//   deno run --allow-read --allow-net tests/run.js live         (about two minutes; "live 0 7" runs the first seven)
globalThis.liveTests = async function ([from = 0, to = 99] = []) {
  AC.config.concurrency = 4;
  const all = [
    ['NeurIPS paper, no DOI (was "Check this")', '[1] Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.', r => r.status === 'verified' && r.entry.arxiv === '1706.03762' && r.entry.booktitle],
    ['GAN paper, "nets" vs "networks"', "[2] Goodfellow, I. et al. (2014) 'Generative adversarial nets', Advances in Neural Information Processing Systems, 27.", r => ['verified', 'review'].includes(r.status) && /generative adversarial net/i.test(r.entry.title) && r.entry.arxiv === '1406.2661' && /neural information/i.test(r.entry.booktitle) && !r.published],
    ['old arXiv DOI, since published (BERT)', '[3] J. Devlin, M.-W. Chang, K. Lee, and K. Toutanova, "BERT: Pre-training of deep bidirectional transformers for language understanding," arXiv preprint arXiv:1810.04805, 2018.', r => r.status === 'verified' && r.entry.doi === '10.48550/arxiv.1810.04805' && r.published && r.published.entry.doi === '10.18653/v1/n19-1423'],
    ['bare arXiv link, since published (ResNet)', 'https://arxiv.org/abs/1512.03385', r => r.status === 'verified' && r.published && /cvpr|computer vision/i.test(r.published.entry.booktitle)],
    ['arXiv with DataCite link to the journal', 'Imamura, Y. (1999). String junctions and their duals in heterotic string theory. arXiv:hep-th/9901001', r => r.status === 'verified' && r.published && r.published.linked && r.published.entry.doi === '10.1143/ptp.101.1155'],
    ['bioRxiv link', 'https://www.biorxiv.org/content/10.1101/2021.10.04.463034v2', r => r.status === 'verified' && /AlphaFold-Multimer/i.test(r.entry.title)],
    ['SSRN link, since published', 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=1619930', r => r.status === 'verified' && r.entry.doi === '10.2139/ssrn.1619930' && r.published && /review of financial studies/i.test(r.published.entry.journal)],
    ['arXiv id that does not exist', 'https://arxiv.org/abs/1712.99999', r => r.status === 'notfound' && r.flags.some(f => f.level === 'bad' && /no paper with the id/.test(f.text))],
    ['retracted paper', 'Wakefield AJ, Murch SH, Anthony A. Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children. Lancet. 1998;351(9103):637-641.', r => r.entry.retracted && r.flags.some(f => /RETRACTED/.test(f.text))],
    ['wrong year and volume', '[9] Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 512, no. 7553, pp. 436-444, 2014.', r => ['verified', 'review'].includes(r.status) && ['year', 'volume'].every(f => r.issues.some(x => x.field === f && x.kind === 'differs'))],
    ['PubMed-only style with PMID', 'LeCun Y, Bengio Y, Hinton G. Deep learning. Nature. 2015. PMID: 26017442', r => r.status === 'verified' && r.entry.doi === '10.1038/nature14539'],
    ['invented reference', 'Smith J, Jones K. Quantum-entangled blockchain governance for the era of digital transformation. Int J Adv Innov Res. 2023;12(4):101-115.', r => r.status === 'notfound'],
    ['invented DOI', '[12] J. Smith, "A study of neural networks," J. Imaginary Res., vol. 3, pp. 1-9, 2020. doi:10.1234/fake.doi.99999', r => r.status === 'notfound' && r.flags.some(f => /not registered/.test(f.text))],
    ['correct paper is not flagged', '[13] K. He, X. Zhang, S. Ren, and J. Sun, "Deep residual learning for image recognition," in Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR), 2016, pp. 770-778.', r => r.status === 'verified' && !r.issues.some(x => x.kind === 'differs')]
  ];
  const cases = all.slice(+from, +to);
  const t0 = performance.now();
  const res = await AC.lookup.resolveAll(cases.map(c => AC.parseReference(c[1])), null, {});
  let ok = 0;
  res.forEach((r, i) => {
    const pass = !!cases[i][2](r); ok += pass;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${cases[i][0]}\n     ${r.status} ${Math.round(r.score * 100)}% [${r.evidence.join('+')}] ${r.entry.type} | ${String(r.entry.title).slice(0, 60)} | ${r.entry.year} | ${r.entry.journal || r.entry.booktitle} | ${r.entry.doi}${r.published ? `\n     published: ${r.published.entry.booktitle || r.published.entry.journal} ${r.published.entry.year} ${r.published.entry.doi} (${r.published.how})` : ''}`
      + (r.issues.length ? `\n     issues: ${r.issues.map(x => `${x.field} ${x.kind}${x.kind === 'differs' ? ` "${x.yours}" / "${x.record}"` : ''}`).join('; ')}` : '') + r.flags.filter(f => f.level !== 'info' || !pass).map(f => `\n     ${f.level}: ${f.text}`).join(''));
  });
  console.log(`\nlive: ${ok}/${cases.length} in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
};
