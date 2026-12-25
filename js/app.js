/**
 * app.js — UI controller: input, settings, live results, side-by-side review, whole-paper checks, export.
 */
(function () {
  'use strict';
  const AC = window.AC;
  const $ = id => document.getElementById(id);
  const el = {
    input: $('refInput'), count: $('refCount'), hint: $('formatHint'), convert: $('convertBtn'), sample: $('sampleBtn'),
    file: $('fileInput'), clear: $('clearBtn'), format: $('formatSelect'), strict: $('strictness'), keyStyle: $('keyStyle'),
    conc: $('concurrency'), concOut: $('concurrencyOut'), mailto: $('mailto'), caps: $('protectCaps'),
    pCr: $('pCrossref'), pOa: $('pOpenalex'), pSs: $('pSemantic'), pBk: $('pBooks'), pEp: $('pEuropepmc'), pDc: $('pDatacite'), oaKey: $('openalexKey'), sort: $('sortBy'), print: $('printBtn'), exportAs: $('exportAs'),
    insights: $('insights'), resume: $('resumeBar'), bibErr: $('bibErrors'), fileBtn: $('fileBtn'), fileStatus: $('fileStatus'),
    err: $('errorSection'), errMsg: $('errorMsg'), results: $('resultsSection'), runbar: $('runbar'),
    bar: $('progressBarFill'), barWrap: $('progressBar'), progressLabel: $('progressLabel'), cancel: $('cancelBtn'),
    summary: $('summary'), scope: $('scope'), acceptV: $('acceptVerifiedBtn'), copy: $('copyBtn'), download: $('downloadBtn'),
    rows: $('rows'), toast: $('toast')
  };

  const FORMAT_HINTS = {
    auto: 'Style is detected for each reference separately.',
    ieee: '[1] J. Smith, "Title of paper," IEEE Trans. X, vol. 10, no. 2, pp. 1–10, 2020.',
    apa: 'Smith, J. (2020). Title of paper. Journal of X, 10(2), 1–10.',
    mla: 'Smith, John. "Title of Paper." Journal of X, vol. 10, no. 2, 2020, pp. 1–10.',
    chicago: 'Smith, John. 2020. "Title of Paper." Journal of X 10 (2): 1–10.',
    vancouver: '1. Smith J. Title of paper. J X. 2020;10(2):1–10.',
    harvard: "Smith, J. (2020) 'Title of paper', Journal of X, 10(2), pp. 1–10."
  };

  const SAMPLE = [
    '[1] K. He, X. Zhang, S. Ren, and J. Sun, "Deep residual learning for image recognition," in Proc. IEEE Conf. Comput. Vis. Pattern Recognit. (CVPR), 2016, pp. 770-778.',
    '[2] Y. LeCun, Y. Bengio, and G. Hinton, "Deep learning," Nature, vol. 521, no. 7553, pp. 436-444, 2015.',
    '[3] Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.',
    '[4] Hazim Shakhatreh et al. Unmanned aerial vehicles (UAVs): A survey on civil applications and key research challenges. IEEE Access, 7:48572-48634, 2019.',
    "[5] Goodfellow, I. et al. (2014) 'Generative adversarial nets', Advances in Neural Information Processing Systems, 27.",
    '[6] https://doi.org/10.1038/nature16961',
    '[7] Smith J, Jones K. Quantum-entangled blockchain governance for the era of digital transformation. Int J Adv Innov Res. 2023;12(4):101-115.'
  ].join('\n');

  // ── State ─────────────────────────────────────────────────────────────────
  // item: { i, raw, parsed, result, running, message, decision, override, pick, keep:{field:true}, usePublished }
  const state = { items: [], filter: 'all', running: false, ctl: null, text: '', preamble: '', skipped: '', own: '', cite: null, dups: [] };
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  };

  // ── Settings ──────────────────────────────────────────────────────────────
  function loadSettings() {
    const s = LS.get('ac-settings', {});
    if (s.format) el.format.value = s.format;
    if (s.strictness) el.strict.value = s.strictness;
    if (s.keyStyle) el.keyStyle.value = s.keyStyle;
    if (s.concurrency) el.conc.value = s.concurrency;
    if (s.mailto) el.mailto.value = s.mailto;
    if (s.protectCaps === false) el.caps.checked = false;
    if (s.providers) { el.pCr.checked = s.providers.crossref !== false; el.pOa.checked = s.providers.openalex !== false; el.pSs.checked = s.providers.semantic !== false; el.pBk.checked = s.providers.books !== false; el.pEp.checked = s.providers.europepmc !== false; el.pDc.checked = s.providers.datacite !== false; }
    if (s.openalexKey) el.oaKey.value = s.openalexKey;
    if (s.exportAs) el.exportAs.value = s.exportAs;
    applySettings(false);
  }
  function applySettings(save = true) {
    const c = AC.config;
    c.mailto = el.mailto.validity.valid ? el.mailto.value.trim() : '';
    c.openalexKey = el.oaKey.value.trim();
    c.strictness = el.strict.value;
    c.concurrency = +el.conc.value;
    c.providers = { crossref: el.pCr.checked, openalex: el.pOa.checked, europepmc: el.pEp.checked, datacite: el.pDc.checked, semantic: el.pSs.checked, books: el.pBk.checked };
    el.concOut.textContent = el.conc.value;
    el.hint.textContent = FORMAT_HINTS[el.format.value] || '';
    if (save) LS.set('ac-settings', { format: el.format.value, strictness: el.strict.value, keyStyle: el.keyStyle.value, concurrency: +el.conc.value, mailto: el.mailto.value, protectCaps: el.caps.checked, providers: c.providers, openalexKey: el.oaKey.value.trim(), exportAs: el.exportAs.value });
  }
  [el.format, el.strict, el.keyStyle, el.conc, el.mailto, el.caps, el.pCr, el.pOa, el.pSs, el.pBk, el.pEp, el.pDc, el.oaKey, el.exportAs].forEach(n => n.addEventListener('change', () => { applySettings(); if (state.items.length && (n === el.keyStyle || n === el.caps)) renderAll(); }));
  el.conc.addEventListener('input', () => { el.concOut.textContent = el.conc.value; });

  // ── Helpers ───────────────────────────────────────────────────────────────
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function toast(msg) { el.toast.textContent = msg; el.toast.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.toast.classList.remove('show'), 2400); }
  function showError(msg) { el.errMsg.textContent = msg; el.err.classList.remove('hidden'); el.err.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  const SRC = { crossref: 'Crossref', openalex: 'OpenAlex', datacite: 'arXiv / DataCite', europepmc: 'Europe PMC', semantic: 'Semantic Scholar', doiresolver: 'DOI resolver', openlibrary: 'Open Library', googlebooks: 'Google Books', local: 'your text only' };
  const ATTENTION = { error: 0, notfound: 1, review: 2, verified: 3, fetching: 4, pending: 4 };
  const STATUS = { pending: ['Waiting', 'pending'], fetching: ['Checking…', 'fetching'], verified: ['Verified', 'verified'], review: ['Check this', 'review'], notfound: ['Not found', 'notfound'], error: ['Lookup failed', 'error'] };

  const keyOpts = () => ({ protectCaps: el.caps.checked });
  const matched = it => !!it.result && (it.result.status === 'verified' || it.result.status === 'review');
  const recordOf = it => (it.usePublished && it.result.published ? it.result.published.entry : it.result.entry);
  /** What this reference exports as: the record, minus any field where the user chose to keep their own value. */
  function entryOf(it) {
    if (it.override != null) { const e = AC.bibfile.parseBib(it.override).entries[0]; if (e) return AC.bibfile.toParsed(e); }
    if (!matched(it)) return it.parsed;
    return it.usePublished ? recordOf(it) : AC.diff.finalEntry(it.parsed, it.result.entry, it.keep);
  }
  /** Entries that came from a .bib file keep their own citation key. */
  function currentKeys() {
    const auto = AC.bibtex.uniqueKeys(state.items.map(it => (it.parsed.bib ? { authors: ['bib' + it.i] } : entryOf(it))), el.keyStyle.value);
    return state.items.map((it, i) => (it.parsed.bib ? it.parsed.bib.key : auto[i]));
  }
  // An uncertain match must not overwrite somebody's library: until it is accepted, their entry goes out unchanged.
  const bibHeld = it => !!it.parsed.bib && !(it.result && (it.result.status === 'verified' || it.result.status === 'review' && (it.decision === 'accept' || it.usePublished)));
  function bibFor(it, key) {
    if (it.override != null) return it.override;
    const src = it.parsed.bib;
    if (!src) return AC.bibtex.entryToBibtex(entryOf(it), key, keyOpts());
    if (bibHeld(it)) return src.text;
    let changes, type = src.type;
    if (it.usePublished) {
      const p = recordOf(it);
      changes = { journal: p.journal, booktitle: p.booktitle, year: p.year, volume: p.volume, number: p.number, pages: p.pages, doi: p.doi, publisher: p.publisher };
      type = p.type;
    } else changes = AC.diff.bibChanges(it.parsed, it.result.entry, it.result.issues, it.keep);
    return Object.keys(changes).length ? AC.bibfile.writeEntry(src, changes, { type, protectCaps: el.caps.checked }) : src.text;
  }
  const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
  const wrong = it => (matched(it) && !it.usePublished ? it.result.issues.filter(x => x.kind === 'differs') : []);
  const inDuplicates = it => state.dups.some(d => d.items.includes(it.i));
  const isUncited = it => !!state.cite && state.cite.mode !== 'none' && state.cite.uncited.includes(it.i);

  let saveTimer = 0, saveWarned = false;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (state.items.length && !AC.session.save(state) && !saveWarned) { saveWarned = true; toast('This list is too large to keep after a refresh. Use Download → Session file.'); } }, 500);
  }

  // ── Side-by-side highlighting ─────────────────────────────────────────────
  const WORD = /[\p{L}\p{N}]+/gu;
  const TRIVIAL = new Set(['the', 'of', 'and', 'in', 'on', 'a', 'an', 'for', 'to', 'vol', 'no', 'pp']);
  const nw = w => AC.normWord(w);
  const wordSet = text => new Set((String(text).match(WORD) || []).map(nw));
  function markWords(text, otherSet, cls) {
    let out = '', last = 0, m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(text))) {
      out += esc(text.slice(last, m.index));
      const n = nw(m[0]);
      const interesting = n.length > 0 && !TRIVIAL.has(n) && (n.length > 1 || /\d/.test(n));
      const flagged = interesting && (cls === 'hit' ? otherSet.has(n) : !otherSet.has(n));
      // on the BibTeX side unflagged words are wrapped too, so hovering a green word on the left can light up its twin on the right
      out += flagged ? `<mark class="${cls}" data-w="${n}">${esc(m[0])}</mark>` : interesting && cls === 'miss' ? `<span class="w" data-w="${n}">${esc(m[0])}</span>` : esc(m[0]);
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  }
  const NEUTRAL_FIELDS = new Set(['doi', 'url', 'eprint', 'archivePrefix', 'publisher', 'address', 'note', 'issn']);

  function renderRaw(it) {
    if (!it.result || it.result.status === 'notfound' || it.result.status === 'error') return esc(it.parsed.bib ? it.parsed.bib.text : it.parsed.raw);
    const e = recordOf(it);
    const bibWords = wordSet([(e.authors || []).join(' '), e.title, e.journal, e.booktitle, e.year, e.volume, e.number, e.pages].join(' '));
    return markWords(it.parsed.bib ? it.parsed.bib.text : it.parsed.raw, bibWords, 'hit');
  }
  function renderBib(it, key) {
    if (it.override != null) return highlightBibSyntax(it.override);
    if (it.parsed.bib) {                                       // .bib input: show the entry as it will be written, changed lines marked
      const flat = s => s.replace(/\s+/g, ' ').replace(/,$/, '').trim(), old = new Set(it.parsed.bib.text.split('\n').map(flat));
      const now = bibFor(it, key);
      return now === it.parsed.bib.text ? highlightBibSyntax(now) : now.split('\n').map(l => { const h = highlightBibSyntax(l); return old.has(flat(l)) || /^[@}]/.test(l) ? h : `<span class="chg">${h}</span>`; }).join('\n');
    }
    const entry = entryOf(it);
    const rawWords = wordSet(it.parsed.raw);
    const compare = it.result && (it.result.status === 'verified' || it.result.status === 'review') && rawWords.size >= 6;   // a bare DOI has nothing to compare
    const fields = AC.bibtex.entryFields(entry, keyOpts());
    const type = fields.length ? (entry.type || 'misc') : 'misc';
    const lines = fields.map(([k, v]) => {
      const val = !compare || NEUTRAL_FIELDS.has(k) ? esc(v)
        : k === 'author' || k === 'editor'   // only surnames are compared: the text often gives initials where the record has full given names
          ? v.split(' and ').map(p => { const [fam, ...giv] = p.split(','); return markWords(fam, rawWords, 'miss') + (giv.length ? ',' + esc(giv.join(',')) : ''); }).join(' and ')
          : markWords(v, rawWords, 'miss');
      return `  <span class="bib-field">${esc(k)}</span> = <span class="bib-brace">{</span><span class="bib-value">${val}</span><span class="bib-brace">}</span>`;
    });
    return `<span class="bib-type">@${esc(type)}</span>{<span class="bib-key">${esc(key)}</span>,\n${lines.join(',\n')}\n<span class="bib-brace">}</span>`;
  }
  function highlightBibSyntax(bib) {
    return bib.split('\n').map(line => {
      let m = line.match(/^@(\w+)\{(.*),\s*$/);
      if (m) return `<span class="bib-type">@${esc(m[1])}</span>{<span class="bib-key">${esc(m[2])}</span>,`;
      m = line.match(/^(\s+)(\w+)(\s*=\s*)\{(.*)\}(,?)$/);
      if (m) return `${m[1]}<span class="bib-field">${esc(m[2])}</span>${m[3]}<span class="bib-brace">{</span><span class="bib-value">${esc(m[4])}</span><span class="bib-brace">}</span>${m[5]}`;
      return esc(line);
    }).join('\n');
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  function statusOf(it) { return it.running ? 'fetching' : it.result ? it.result.status : 'pending'; }

  function rowHtml(it, key, animate) {
    const st = statusOf(it);
    const [label, cls] = STATUS[st];
    const r = it.result, ok = matched(it) && !it.running, bad = ok ? wrong(it) : [], n = bad.filter(x => !it.keep[x.field]).length;
    const pct = r && (r.status === 'verified' || r.status === 'review') ? ` ${Math.round(r.score * 100)}%` : '';
    const decision = it.decision === 'accept' ? ' <span class="chip chip-accepted">✓ accepted</span>' : it.decision === 'reject' ? ' <span class="chip chip-rejected">✕ rejected</span>' : '';
    const busy = st === 'fetching' || st === 'pending';
    const flags = r ? r.flags.map(f => `<li class="flag-${f.level}">${esc(f.text)}</li>`).join('') : '';
    const pick = matched(it) ? it.pick : -1, others = r ? r.candidates.length - (pick >= 0 ? 1 : 0) : 0;
    const alts = others > 0 ? `<details class="alts"><summary>${pick >= 0 ? 'Other possible matches' : 'Closest records found — probably not this one'} (${others})</summary><ul>${r.candidates.map((c, ci) => ci === pick ? '' :
      `<li><div><strong>${esc(c.cand.title)}</strong><span class="alt-meta">${esc(c.cand.authors.slice(0, 3).map(a => AC.familyName(a)).join(', '))}${c.cand.authors.length > 3 ? ' et al.' : ''} · ${esc(c.cand.year)} · ${esc(c.cand.journal || c.cand.booktitle)} · ${SRC[c.cand.source]} · ${Math.round(c.score * 100)}% match</span></div><button class="btn btn-ghost btn-sm" data-act="use" data-ci="${ci}" type="button">Use this</button></li>`).join('')}</ul></details>` : '';

    const left = it.editingRaw
      ? `<textarea class="edit-area" id="edit-raw-${it.i}" rows="${it.parsed.bib ? 9 : 4}">${esc(it.parsed.bib ? it.parsed.bib.text : it.parsed.raw)}</textarea><div class="edit-btns"><button class="btn btn-primary btn-sm" data-act="rerun" type="button">Re-check this text</button><button class="btn btn-ghost btn-sm" data-act="cancel-raw" type="button">Cancel</button></div>`
      : it.parsed.bib ? `<pre class="bib">${renderRaw(it)}</pre>` : `<div class="ref-text">${renderRaw(it)}</div>`;
    const right = busy ? `<div class="bib-wait"><div class="msg"><span class="spin">◌</span><span class="msg-t">${esc(it.message || 'Waiting…')}</span></div><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>`
      : it.editingBib ? `<textarea class="edit-area mono" id="edit-bib-${it.i}" rows="9" spellcheck="false">${esc(bibFor(it, key))}</textarea><div class="edit-btns"><button class="btn btn-primary btn-sm" data-act="save-bib" type="button">Save</button><button class="btn btn-ghost btn-sm" data-act="cancel-bib" type="button">Cancel</button>${it.override != null ? '<button class="btn btn-ghost btn-sm" data-act="reset-bib" type="button">Reset to generated</button>' : ''}</div>`
      : `<pre class="bib">${renderBib(it, key)}</pre>`;

    const badges = [
      n ? `<button class="chip chip-issue" data-act="goto-issues" type="button">${n} field${n === 1 ? '' : 's'} differ${n === 1 ? 's' : ''}</button>` : '',
      ok && r.published ? `<span class="chip chip-pub">${it.usePublished ? 'citing published version' : 'published since'}</span>` : '',
      inDuplicates(it) ? '<span class="chip chip-dup">duplicate</span>' : '', isUncited(it) ? '<span class="chip chip-dup">never cited</span>' : ''].join('');

    return `<article class="row row-${cls}${it.decision === 'reject' ? ' is-rejected' : ''}${animate ? '' : ' static'}${it.justDone ? ' just-done' : ''}" data-i="${it.i}" id="row-${it.i}" style="--n:${Math.min(it.i, 14)}">
  <header class="row-head">
    <span class="row-num">[${it.i + 1}]</span>
    <span class="chip chip-${cls}" title="${r ? `Match confidence ${Math.round(r.score * 100)}%` : ''}">${label}${pct}</span>${decision}${badges}
    ${r && r.status !== 'notfound' && r.status !== 'error' ? `<span class="src" title="Databases that returned this same record">${r.evidence && r.evidence.length > 1 ? 'confirmed by ' + r.evidence.map(e => SRC[e] || e).join(' + ') : 'via ' + (SRC[r.source] || r.source)}</span>` : ''}
    <span class="row-actions">
      <button class="icon-btn${it.decision === 'accept' ? ' on' : ''}" data-act="accept" type="button" title="Mark as correct" ${busy ? 'disabled' : ''}>✓ Accept</button>
      <button class="icon-btn${it.decision === 'reject' ? ' on' : ''}" data-act="reject" type="button" title="Leave out of the export" ${busy ? 'disabled' : ''}>✕ Reject</button>
      <button class="icon-btn" data-act="edit-raw" type="button" title="Fix your reference text and look it up again">Edit text</button>
      <button class="icon-btn" data-act="edit-bib" type="button" title="Edit the BibTeX by hand" ${busy ? 'disabled' : ''}>Edit BibTeX</button>
      <button class="icon-btn" data-act="retry" type="button" title="Look this reference up again" ${it.running ? 'disabled' : ''}>↻</button>
    </span>
  </header>
  <div class="pair">
    <section class="pane pane-ref" aria-label="Your reference ${it.i + 1}"><h4>Your reference</h4>${left}</section>
    <section class="pane pane-bib" aria-label="BibTeX ${it.i + 1}"><h4>${it.parsed.bib ? 'Corrected entry' : 'BibTeX'}${it.override != null ? ' <span class="edited">edited</span>' : ''}</h4>${right}</section>
  </div>
  ${ok ? publishedHtml(it) + issuesHtml(it) : ''}
  ${flags ? `<ul class="flags">${flags}</ul>` : ''}${busy ? '' : moreHtml(it)}${alts}
</article>`;
  }

  function publishedHtml(it) {
    const p = it.result.published; if (!p) return '';
    const e = p.entry, where = [e.journal || e.booktitle, e.year].filter(Boolean).join(', ');
    return `<div class="published${it.usePublished ? ' on' : ''}"><div><strong>${it.usePublished ? 'Using the published version' : 'This preprint has been published'}</strong>
      <span>${esc(where)}${e.doi ? ` · <a href="https://doi.org/${encodeURI(e.doi)}" target="_blank" rel="noopener">${esc(e.doi)}</a>` : ''} <em>(${esc(p.how)})</em></span></div>
      <button class="btn ${it.usePublished ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="published" type="button">${it.usePublished ? 'Go back to the preprint' : 'Cite the published version'}</button></div>`;
  }

  function issuesHtml(it) {
    if (it.usePublished) return '';
    const all = it.result.issues, bad = all.filter(x => x.kind === 'differs'), miss = all.filter(x => x.kind === 'missing');
    if (!all.length) return '';
    const held = bibHeld(it) ? `<p class="issue-note">This match is uncertain, so your entry is left exactly as it is. Press <b>Accept</b> to apply the record's values.</p>` : '';
    return `<div class="issues">${bad.length ? `<table><caption>What differs from the record</caption><thead><tr><th>Field</th><th>Your text</th><th>Record</th><th>Use</th></tr></thead><tbody>${bad.map(x => {
      const mine = !!it.keep[x.field];
      return `<tr><th scope="row">${esc(x.label)}</th><td class="${mine ? 'chosen' : 'dropped'}">${esc(x.yours)}</td><td class="${mine ? 'dropped' : 'chosen'}">${esc(x.record)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</td>
        <td class="use"><button type="button" class="seg${mine ? '' : ' on'}" data-act="fix" data-f="${x.field}" aria-pressed="${!mine}">Record</button><button type="button" class="seg${mine ? ' on' : ''}" data-act="keep" data-f="${x.field}" aria-pressed="${mine}">Mine</button></td></tr>`;
    }).join('')}</tbody></table>` : ''}${miss.length ? `<p class="issue-note">Added from the record: ${miss.map(x => `<b>${esc(x.label)}</b> ${esc(x.record)}`).join(' · ')}</p>` : ''}${held}</div>`;
  }

  /** Abstract, where the paper cites it, formatted versions, links. */
  function moreHtml(it) {
    const e = entryOf(it), rec = matched(it) ? recordOf(it) : null, o = it.open || {}, c = state.cite && state.cite.mode !== 'none' ? state.cite.perRef[it.i] : null, parts = [];
    const X = AC.exporter, oa = rec && safeUrl(rec.oaUrl || it.result.entry.oaUrl), doi = e.doi && `https://doi.org/${encodeURI(e.doi)}`;
    if (rec && (rec.abstract || rec.doi)) parts.push(`<details data-d="abs"${o.abs ? ' open' : ''}><summary>Abstract</summary><p class="abstract">${rec.abstract ? esc(rec.abstract) : esc(it.absMsg || 'Looking for the abstract…')}</p></details>`);
    if (c && c.count) parts.push(`<details data-d="cite"${o.cite ? ' open' : ''}><summary>Where you cite it (${c.count})</summary><ul class="contexts">${c.contexts.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>`);
    parts.push(`<details data-d="fmt"${o.fmt ? ' open' : ''}><summary>APA · IEEE · Vancouver</summary>${Object.entries(X.STYLES).map(([k, s]) => `<div class="fmt"><b>${s.label}</b><span>${X.toHtml(X.format(e, k))}</span><button class="icon-btn" data-act="copy-style" data-style="${k}" type="button">Copy</button></div>`).join('')}</details>`);
    const links = [oa ? `<a href="${esc(oa)}" target="_blank" rel="noopener">Free full text ↗</a>` : '', doi ? `<a href="${esc(doi)}" target="_blank" rel="noopener">DOI ↗</a>` : '',
      matched(it) ? '' : `<a href="https://scholar.google.com/scholar?q=${encodeURIComponent((it.parsed.title || it.parsed.raw).slice(0, 200))}" target="_blank" rel="noopener">Search Google Scholar ↗</a>`].join('');
    return `<div class="more">${parts.join('')}<span class="links">${links}</span></div>`;
  }

  function renderAll(animate) {
    const keys = currentKeys();
    const vis = state.items.filter(it => matchesFilter(it));
    if (el.sort.value === 'attention') vis.sort((a, b) => (ATTENTION[statusOf(a)] - ATTENTION[statusOf(b)]) || a.i - b.i);
    el.rows.innerHTML = vis.map(it => rowHtml(it, keys[it.i], animate === true)).join('') || '<p class="empty">Nothing in this filter.</p>';
    renderSummary();
  }
  // ── Checks on the whole paper ─────────────────────────────────────────────
  function rebuildAnalysis() {
    state.dups = AC.analysis.duplicates(state.items.map(it => (matched(it) ? it.result.entry : it.parsed)));
  }
  const ref = (i, text) => `<button type="button" class="ref-link" data-goto="${i}">${text || '[' + (i + 1) + ']'}</button>`;
  const short = it => { const e = matched(it) ? it.result.entry : it.parsed; return esc((AC.familyName((e.authors || [])[0] || '') || '?') + (e.year ? ' ' + e.year : '') + ' — ' + (e.title || it.parsed.raw).slice(0, 70)); };

  function renderInsights() {
    if (!state.items.length) { el.insights.innerHTML = ''; return; }
    const done = state.items.filter(it => it.result).length, cards = [];
    const card = (id, title, head, tone, body, open) => cards.push(`<details class="insight tone-${tone}" data-c="${id}"${(state.openCards || {})[id] ?? open ? ' open' : ''}><summary><span>${title}</span><strong>${head}</strong></summary><div class="insight-body">${body}</div></details>`);

    // 1 citations in the text
    const c = state.cite;
    if (c) {
      const list = [], problems = c.uncited.length + c.missing.length + c.yearMismatch.length + c.gaps.length + c.duplicateNumbers.length;
      const block = (t, items) => { if (items.length) list.push(`<h5>${t}</h5><ul>${items.join('')}</ul>`); };
      if (c.mode !== 'none') block('In the list but never cited', c.uncited.map(i => `<li>${ref(i)} ${short(state.items[i])}</li>`));
      block('Cited but not in the list', c.missing.map(m => `<li><b>${esc(m.label)}</b> <q>${esc(m.context)}</q></li>`));
      block('Cited with a different year than the list', c.yearMismatch.map(m => `<li><b>${esc(m.label)}</b> — the list has ${esc(m.listed)}: ${m.refs.map(i => ref(i)).join(' ')} <q>${esc(m.context)}</q></li>`));
      if (c.gaps.length) list.push(`<h5>Numbers missing from the list</h5><p>${c.gaps.slice(0, 40).map(n => `[${n}]`).join(', ')}${c.gaps.length > 40 ? '…' : ''}</p>`);
      if (c.duplicateNumbers.length) list.push(`<h5>Numbers used twice in the list</h5><p>${c.duplicateNumbers.map(n => `[${n}]`).join(', ')}</p>`);
      if (c.outOfOrder) list.push(`<p class="muted">Numbers are not in order of first appearance: ${esc(c.outOfOrder.label)} is first cited after ${esc(c.outOfOrder.after)}. IEEE and Vancouver number references in the order they are cited; alphabetical lists do not.</p>`);
      if (c.implied && c.mode === 'numeric') list.push('<p class="muted">The reference list had no visible numbers, so they were counted in order (1, 2, 3…).</p>');
      if (c.note) list.push(`<p class="muted">${esc(c.note)}</p>`);
      if (!c.hasBody) list.push('<p class="muted">Upload or paste the whole paper, not just its reference list, to check whether every reference is cited and every citation has a reference.</p>');
      else if (c.mode !== 'none') list.unshift(`<p>${c.total} citation${c.total === 1 ? '' : 's'} found in the text (${c.mode === 'numeric' ? 'numbered' : 'author–year'} style).</p>`);
      card('cite', 'Citations in the text', !c.hasBody ? (problems ? `${problems} to check` : 'Needs the full paper') : c.mode === 'none' ? 'Could not check' : problems ? `${problems} to check` : 'All match', !c.hasBody && !problems || c.mode === 'none' && !problems ? 'idle' : problems ? 'warn' : 'ok', list.join(''), problems > 0);
    }
    // 2 duplicates
    card('dup', 'Duplicates', state.dups.length ? `${state.dups.length} found` : 'None', state.dups.length ? 'warn' : 'ok', state.dups.length ? `<ul>${state.dups.map(d => `<li>${d.items.map(i => ref(i)).join(' ')} ${short(state.items[d.items[0]])} <em>(${esc(d.why)})</em></li>`).join('')}</ul>` : '<p class="muted">No reference appears twice.</p>', state.dups.length > 0);
    // 3 preprints
    const pub = state.items.filter(it => matched(it) && it.result.published), waiting = pub.filter(it => !it.usePublished), pre = state.items.filter(it => matched(it) && AC.preprint.isPreprint(it.result.entry));
    card('pub', 'Preprints', pub.length ? `${pub.length} published since` : pre.length ? `${pre.length}, none published` : 'None', waiting.length ? 'warn' : pre.length ? 'idle' : 'ok',
      (pub.length ? `<ul>${pub.map(it => `<li>${ref(it.i)} ${short(it)} → <b>${esc([it.result.published.entry.journal || it.result.published.entry.booktitle, it.result.published.entry.year].filter(Boolean).join(', '))}</b>${it.usePublished ? ' ✓' : ''}</li>`).join('')}</ul>${waiting.length ? '<button class="btn btn-primary btn-sm" data-ins="publish-all" type="button">Cite the published version of all of them</button>' : ''}` : '')
      + (pre.length > pub.length ? `<p class="muted">${pre.length - pub.length} preprint${pre.length - pub.length === 1 ? ' has' : 's have'} no published version in Crossref, OpenAlex, DataCite or Europe PMC. Conference papers without a DOI (such as NeurIPS and ICLR) cannot be detected this way.</p>` : pre.length ? '' : '<p class="muted">No arXiv, SSRN, bioRxiv or similar preprints in this list.</p>'), waiting.length > 0);
    // 4 statistics
    const s = stats();
    const tall = Math.max(1, ...s.bars.map(b => b.n));
    card('stat', 'List statistics', s.medianAge === null ? `${s.n} references` : `Median age ${s.medianAge} y`, 'idle', `<dl class="stat-grid">
      <div><dt>With a DOI</dt><dd>${s.doiPct}%</dd></div><div><dt>Last 5 years</dt><dd>${s.recentPct}%</dd></div><div><dt>Free to read</dt><dd>${s.openPct}%</dd></div><div><dt>Preprints</dt><dd>${s.preprintPct}%</dd></div><div><dt>Self-citations</dt><dd id="selfPct">${s.selfPct === null ? '–' : s.selfPct + '%'}</dd></div><div><dt>Retracted</dt><dd class="${s.retracted ? 'bad' : ''}">${s.retracted}</dd></div></dl>
      ${s.bars.length > 1 ? `<div class="years" role="img" aria-label="References per ${s.step === 1 ? 'year' : 'five years'}: ${s.bars.map(b => `${b.from}: ${b.n}`).join(', ')}">${s.bars.map(b => `<div title="${s.step === 1 ? b.from : b.from + '–' + b.to}: ${b.n}"><i style="height:${Math.round(b.n / tall * 100)}%"></i><span>${s.step === 1 ? "'" + String(b.from).slice(2) : b.from}</span></div>`).join('')}</div>` : ''}
      ${s.topVenues.length ? `<p class="muted">Most cited venues: ${s.topVenues.map(([v, k]) => `${esc(v)} (${k})`).join(' · ')}</p>` : ''}
      <label class="own">Surnames of this paper's authors, for the self-citation rate <input type="text" id="ownNames" value="${esc(state.own)}" placeholder="Smith, Garcia"></label>`, false);
    el.insights.innerHTML = `<div class="insight-grid">${cards.join('')}</div>${done < state.items.length ? `<p class="muted insight-wait">${done} of ${state.items.length} references looked up so far; these numbers will settle when the check finishes.</p>` : ''}`;
  }
  const stats = () => AC.analysis.statistics(state.items.map(it => ({ entry: matched(it) ? it.result.entry : it.parsed })), state.own.split(/[,;]+/).map(x => x.trim()).filter(Boolean));

  function renderResume() {
    const left = state.items.filter(it => !it.result).length;
    el.resume.hidden = state.running || !left;
    if (left) $('resumeText').textContent = `${left} of ${state.items.length} references have not been checked yet.`;
  }

  function renderRow(i) {
    const node = $('row-' + i);
    const it = state.items[i];
    if (!node) return;
    if (!matchesFilter(it)) { node.remove(); renderSummary(); return; }
    node.outerHTML = rowHtml(it, currentKeys()[i], false);
    it.justDone = false;
    renderSummary();
  }
  const matchesFilter = it => state.filter === 'all' || statusOf(it) === state.filter || (state.filter === 'rejected' && it.decision === 'reject')
    || (state.filter === 'differs' && wrong(it).length > 0) || (state.filter === 'published' && matched(it) && !!it.result.published) || (state.filter === 'duplicate' && inDuplicates(it)) || (state.filter === 'uncited' && isUncited(it));

  function renderSummary() {
    const c = { all: state.items.length, verified: 0, review: 0, notfound: 0, error: 0, rejected: 0, differs: 0, published: 0, duplicate: 0, uncited: 0 };
    state.items.forEach(it => { if (wrong(it).length) c.differs++; if (matched(it) && it.result.published) c.published++; if (inDuplicates(it)) c.duplicate++; if (isUncited(it)) c.uncited++; const s = statusOf(it); if (c[s] !== undefined) c[s]++; if (it.decision === 'reject') c.rejected++; });
    const chip = (key, label) => c[key] || key === 'all' ? `<button type="button" class="filter${state.filter === key ? ' on' : ''}" data-filter="${key}" aria-pressed="${state.filter === key}">${label} <b>${c[key]}</b></button>` : '';
    if (state.filter !== 'all' && !c[state.filter] && !state.running) { state.filter = 'all'; setTimeout(renderAll, 0); }
    const tot = Math.max(1, c.verified + c.review + c.notfound + c.error);
    $('ratio').innerHTML = ['verified', 'review', 'notfound', 'error'].map(k => `<i class="r-${k}" style="flex-grow:${c[k] / tot}" title="${c[k]} ${k}"></i>`).join('');
    el.summary.innerHTML = chip('all', 'All') + chip('verified', '✔ Verified') + chip('review', '⚠ Check this') + chip('notfound', '✕ Not found') + chip('error', 'Failed') + chip('differs', 'Fields differ') + chip('published', 'Published since') + chip('duplicate', 'Duplicates') + chip('uncited', 'Never cited') + chip('rejected', 'Rejected');
  }

  // ── Running ───────────────────────────────────────────────────────────────
  function setRunning(on) {
    state.running = on;
    el.convert.disabled = on;
    el.convert.classList.toggle('busy', on);
    el.convert.querySelector('span').textContent = on ? 'Working…' : 'Convert & Verify';
    el.runbar.hidden = !on;
    if (!on) el.cancel.disabled = false;
  }
  function setProgress(done, total) {
    const p = total ? Math.round(done / total * 100) : 0;
    el.bar.style.width = p + '%';
    el.barWrap.setAttribute('aria-valuenow', p);
    el.progressLabel.textContent = `${done} of ${total} checked`;
  }

  async function run() {
    if (state.running) return;
    const text = el.input.value;
    el.err.classList.add('hidden');
    if (!text.trim()) { showError('Paste some references first.'); el.input.focus(); return; }
    applySettings(false);
    if (!Object.values(AC.config.providers).some(Boolean)) { showError('Select at least one database in Options.'); return; }
    const isBib = AC.bibfile.looksLikeBib(text), lib = isBib ? AC.bibfile.parseBib(text) : null, prep = isBib ? null : AC.prepareInput(text);
    showBibErrors(lib ? lib.errors : []);
    const refs = isBib ? lib.entries : AC.splitReferences(text);
    if (prep && prep.foundSection) toast('Found the References section; the rest of the paper is used to check your citations');
    if (!refs.length) { showError(isBib ? 'No entry in this .bib text could be read.' : 'No references detected. Put each reference on its own line (or separate them with a blank line).'); return; }

    state.items = refs.map((r, i) => ({ i, raw: isBib ? r.text : r, parsed: isBib ? AC.bibfile.toParsed(r) : AC.parseReference(r, el.format.value), result: null, running: false, message: '', decision: 'auto', override: null, pick: 0, keep: {}, usePublished: false }));
    state.text = text; state.preamble = isBib ? lib.preamble : ''; state.skipped = isBib ? lib.skipped : ''; state.openCards = {};
    state.cite = isBib ? null : AC.citations.check(prep.body, state.items);
    rebuildAnalysis();
    state.filter = 'all';
    el.results.classList.remove('hidden');
    renderAll(true); renderInsights();
    el.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await resolveItems(state.items.map(it => it.i));
    const st = LS.get('ac-stats', {});                                  // local-only usage counters (shown on the About page)
    LS.set('ac-stats', { refs: (st.refs || 0) + state.items.length, verified: (st.verified || 0) + state.items.filter(it => it.result && (it.result.status === 'verified' || it.result.status === 'review')).length });
  }

  function showBibErrors(errors) {
    el.bibErr.hidden = !errors.length;
    el.bibErr.innerHTML = errors.length ? `<b>${errors.length} entr${errors.length === 1 ? 'y' : 'ies'} could not be read</b> and will be copied unchanged to the end of the downloaded file.<ul>${errors.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
  }

  async function resolveItems(indices) {
    state.ctl = new AbortController();
    setRunning(true); setProgress(0, indices.length);
    renderResume();
    indices.forEach(i => { state.items[i].keep = {}; state.items[i].usePublished = false; state.items[i].absMsg = ''; state.items[i].result = null; state.items[i].running = false; state.items[i].message = 'Waiting…'; });
    const t0 = performance.now();
    try {
      await AC.lookup.resolveAll(indices.map(i => state.items[i].parsed), state.ctl.signal, {
        onUpdate: (k, s, msg) => { const it = state.items[indices[k]]; it.running = true; it.message = msg; patchWait(it); },
        onDone: (k, res) => { const it = state.items[indices[k]]; it.running = false; it.result = res; it.pick = 0; it.justDone = true; renderRow(it.i); if (document.activeElement?.id !== 'ownNames') { rebuildAnalysis(); renderInsights(); } saveSoon(); },
        onProgress: setProgress
      });
    } finally {
      state.items.forEach(it => { if (it.running) { it.running = false; it.message = ''; } });
      setRunning(false);
      rebuildAnalysis(); renderAll(); renderInsights(); renderResume(); saveSoon();
      const aborted = state.ctl.signal.aborted;
      toast(aborted ? 'Cancelled' : `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      if (!aborted && indices.length > 1 && indices.every(i => state.items[i].result && state.items[i].result.status === 'verified') && window.confettiBurst) window.confettiBurst();
    }
  }
  function patchWait(it) {
    const w = document.querySelector(`#row-${it.i} .bib-wait`);
    const t = w && w.querySelector('.msg-t');
    if (t) t.textContent = it.message; else renderRow(it.i);
  }

  // ── Row actions (event delegation) ────────────────────────────────────────
  el.rows.addEventListener('click', async ev => {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.row'); const it = state.items[+row.dataset.i];
    const act = btn.dataset.act;
    if (act === 'keep' || act === 'fix') it.keep[btn.dataset.f] = act === 'keep';
    else if (act === 'published') { it.usePublished = !it.usePublished; it.override = null; setTimeout(renderInsights, 0); }
    else if (act === 'goto-issues') { row.querySelector('.issues')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    else if (act === 'copy-style') { await copyText(AC.exporter.format(entryOf(it), btn.dataset.style), true); toast(`${AC.exporter.STYLES[btn.dataset.style].label} reference copied`); return; }
    else if (act === 'accept') it.decision = it.decision === 'accept' ? 'auto' : 'accept';
    else if (act === 'reject') it.decision = it.decision === 'reject' ? 'auto' : 'reject';
    else if (act === 'edit-raw') it.editingRaw = true;
    else if (act === 'cancel-raw') it.editingRaw = false;
    else if (act === 'edit-bib') it.editingBib = true;
    else if (act === 'cancel-bib') it.editingBib = false;
    else if (act === 'reset-bib') { it.override = null; it.editingBib = false; }
    else if (act === 'save-bib') { it.override = $('edit-bib-' + it.i).value.trim(); it.editingBib = false; it.decision = it.decision === 'reject' ? 'auto' : 'accept'; }
    else if (act === 'use') {
      const ci = +btn.dataset.ci, C = it.result.candidates, chosen = C.splice(ci, 1)[0];
      C.unshift(chosen); it.pick = 0; it.keep = {}; it.usePublished = false;
      it.result.entry = Object.assign({}, chosen.cand, { raw: it.parsed.raw });
      it.result.source = chosen.cand.source; it.result.evidence = [chosen.cand.source]; it.result.score = chosen.score; it.result.status = 'review'; it.result.published = null;
      it.result.issues = AC.diff.compare(it.parsed, it.result.entry);
      it.result.flags = [{ level: 'warn', text: 'You chose this match yourself — check that it looks right, then press Accept.' }];
      if (chosen.cand.retracted) it.result.flags.unshift({ level: 'bad', text: 'This work has been RETRACTED or withdrawn.' });
      rebuildAnalysis(); setTimeout(renderInsights, 0);
      it.override = null;
    }
    else if (act === 'rerun' || act === 'retry') {
      if (act === 'rerun') {
        const typed = $('edit-raw-' + it.i).value, txt = it.parsed.bib ? typed.trim() : AC.normalizeInput(typed);
        if (txt.length < 8) return;
        const own = it.parsed.bib && AC.bibfile.parseBib(txt).entries[0];
        it.parsed = own ? AC.bibfile.toParsed(own) : AC.parseReference(txt, el.format.value); it.raw = txt; it.editingRaw = false;
      }
      it.decision = 'auto'; it.override = null;
      renderRow(it.i);
      if (!state.running) await resolveItems([it.i]);
      return;
    }
    renderRow(it.i); saveSoon();
  });
  // remember which panels are open, and fetch an abstract the first time it is asked for
  el.rows.addEventListener('toggle', async ev => {
    const d = ev.target; if (!d.dataset || !d.dataset.d) return;
    const it = state.items[+d.closest('.row').dataset.i]; it.open = Object.assign({}, it.open, { [d.dataset.d]: d.open });
    if (d.dataset.d !== 'abs' || !d.open || !matched(it) || recordOf(it).abstract || it.absMsg) return;
    const rec = recordOf(it);
    it.absMsg = 'Looking for the abstract…';
    try { rec.abstract = await AC.lookup.fetchAbstract(rec); } catch (_) {}
    if (!rec.abstract) it.absMsg = 'No abstract is available from the free databases. Open the DOI link to read it on the publisher\'s site.';
    const p = document.querySelector(`#row-${it.i} .abstract`); if (p) p.textContent = rec.abstract || it.absMsg;
    saveSoon();
  }, true);
  el.insights.addEventListener('toggle', ev => { const d = ev.target; if (d.dataset && d.dataset.c) (state.openCards = state.openCards || {})[d.dataset.c] = d.open; }, true);
  el.insights.addEventListener('click', ev => {
    const go = ev.target.closest('[data-goto]');
    if (go) {
      if (!$('row-' + go.dataset.goto)) { state.filter = 'all'; renderAll(); }
      const row = $('row-' + go.dataset.goto); if (!row) return;
      row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('just-done'); setTimeout(() => row.classList.remove('just-done'), 1200);
    } else if (ev.target.closest('[data-ins="publish-all"]')) {
      let k = 0; state.items.forEach(it => { if (matched(it) && it.result.published && !it.usePublished) { it.usePublished = true; it.override = null; k++; } });
      renderAll(); renderInsights(); saveSoon(); toast(`${k} preprint${k === 1 ? '' : 's'} switched to the published version`);
    }
  });
  el.insights.addEventListener('input', ev => {
    if (ev.target.id !== 'ownNames') return;
    state.own = ev.target.value; const v = stats().selfPct; $('selfPct').textContent = v === null ? '–' : v + '%'; saveSoon();
  });
  $('resumeBtn').addEventListener('click', () => { if (!state.running) resolveItems(state.items.filter(it => !it.result).map(it => it.i)); });
  // hovering a highlighted word lights up the same word on the other side of the pair
  function linkWords(ev, on) {
    const m = ev.target.closest && ev.target.closest('[data-w]');
    if (!m) return;
    m.closest('.row').querySelectorAll(`[data-w="${m.dataset.w}"]`).forEach(x => x.classList.toggle('link', on));
  }
  el.rows.addEventListener('mouseover', ev => linkWords(ev, true));
  el.rows.addEventListener('mouseout', ev => linkWords(ev, false));

  // keyboard review: J/K move, A accept, R reject, E edit BibTeX
  let kbIndex = -1;
  function focusRow(delta) {
    const rows = [...el.rows.querySelectorAll('.row')];
    if (!rows.length) return;
    kbIndex = Math.max(0, Math.min(rows.length - 1, kbIndex + delta));
    rows.forEach(r => r.classList.remove('kb'));
    rows[kbIndex].classList.add('kb');
    rows[kbIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  document.addEventListener('keydown', ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || el.results.classList.contains('hidden')) return;
    const k = ev.key.toLowerCase();
    if (k === 'j') focusRow(1);
    else if (k === 'k') focusRow(-1);
    else if (k === 'escape') { el.rows.querySelectorAll('.kb').forEach(r => r.classList.remove('kb')); kbIndex = -1; }
    else if ('are'.includes(k) && k.length === 1) {
      const row = el.rows.querySelector('.row.kb');
      const b = row && row.querySelector(`[data-act="${{ a: 'accept', r: 'reject', e: 'edit-bib' }[k]}"]`);
      if (b && !b.disabled) { ev.preventDefault(); const i = +row.dataset.i; b.click(); const nr = document.getElementById('row-' + i); if (nr) nr.classList.add('kb'); }
    }
  });

  el.summary.addEventListener('click', ev => {
    const b = ev.target.closest('[data-filter]'); if (!b) return;
    state.filter = state.filter === b.dataset.filter ? 'all' : b.dataset.filter;
    renderAll();
  });
  el.sort.addEventListener('change', renderAll);
  el.acceptV.addEventListener('click', () => {
    let n = 0; state.items.forEach(it => { if (it.result?.status === 'verified' && it.decision === 'auto') { it.decision = 'accept'; n++; } });
    renderAll(); saveSoon(); toast(`${n} verified reference${n === 1 ? '' : 's'} accepted`);
  });
  el.cancel.addEventListener('click', () => { state.ctl?.abort(); el.cancel.disabled = true; });

  // ── Export ────────────────────────────────────────────────────────────────
  /** Items the current export scope covers. */
  function exported() {
    const scope = el.scope.value;
    return state.items.filter(it => it.result && it.decision !== 'reject' && (scope === 'all' || it.decision === 'accept' || scope === 'verified' && it.result.status === 'verified'));
  }
  function buildBib() {
    const keys = currentKeys();
    const parts = exported().map(it => {
      const s = it.result.status, held = bibHeld(it) ? 'left unchanged' : 'verify manually';
      const note = it.decision === 'accept' || s === 'verified' ? '' : `% [${it.i + 1}] ${s === 'review' ? 'CHECK - match is uncertain' : s === 'error' ? 'NOT CHECKED - lookup failed' : 'NOT VERIFIED - no database record found'}; ${held}\n`;
      return (it.parsed.bib && it.parsed.bib.lead ? it.parsed.bib.lead + '\n' : '') + note + bibFor(it, keys[it.i]);
    });
    return parts.length ? (state.preamble ? state.preamble + '\n\n' : '') + parts.join('\n\n') + '\n' + (state.skipped && el.scope.value === 'all' ? `\n% The text below could not be read as BibTeX entries and is copied unchanged.\n${state.skipped}\n` : '') : '';
  }
  function buildReportCsv() {
    const keys = currentKeys();
    const cell = v => { const t = String(v == null ? '' : v); return '"' + (/^[=+@\t]|^-(?!\d)/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"'; };   // leading = + - @ would run as a formula in Excel
    const head = ['#', 'status', 'confidence_%', 'your_decision', 'cite_key', 'your_reference', 'fields_that_differ', 'published_version', 'times_cited_in_text', 'duplicate_of', 'matched_title', 'matched_authors', 'year', 'venue', 'doi', 'isbn', 'confirmed_by', 'flags'];
    const rows = state.items.map(it => {
      const r = it.result, e = r ? r.entry : it.parsed;
      return [it.i + 1, r ? r.status : 'pending', r && r.score ? Math.round(r.score * 100) : '', it.decision, keys[it.i], it.parsed.raw,
        wrong(it).map(x => `${x.label}: "${x.yours}" -> "${x.record}"`).join(' | '), r && r.published ? [r.published.entry.journal || r.published.entry.booktitle, r.published.entry.year, r.published.entry.doi].filter(Boolean).join(', ') : '',
        state.cite && state.cite.mode !== 'none' ? state.cite.perRef[it.i].count : '', state.dups.filter(d => d.items.includes(it.i)).flatMap(d => d.items).filter(i => i !== it.i).map(i => i + 1).join(' '),
        r && (r.status === 'verified' || r.status === 'review') ? e.title : '', r && (r.status === 'verified' || r.status === 'review') ? (e.authors || []).join('; ') : '',
        e.year, e.journal || e.booktitle || e.publisher || '', e.doi || '', e.isbn || '', r && r.evidence ? r.evidence.map(x => SRC[x] || x).join(' + ') : '',
        r ? r.flags.filter(f => f.level !== 'info' || /RETRACT|not registered/.test(f.text)).map(f => f.text).join(' | ') : ''].map(cell).join(',');
    });
    return String.fromCharCode(0xFEFF) + [head.map(cell).join(',')].concat(rows).join(String.fromCharCode(13, 10));
  }
  const FORMATS = {
    bib: { name: 'references.bib', type: 'application/x-bibtex', build: buildBib },
    ris: { name: 'references.ris', type: 'application/x-research-info-systems', build: () => AC.exporter.ris(pairs()) },
    csl: { name: 'references.json', type: 'application/json', build: () => AC.exporter.cslJson(pairs()) },
    apa: { name: 'references-apa.txt', type: 'text/plain', style: 'apa' }, ieee: { name: 'references-ieee.txt', type: 'text/plain', style: 'ieee' }, vancouver: { name: 'references-vancouver.txt', type: 'text/plain', style: 'vancouver' },
    csv: { name: 'reference-audit.csv', type: 'text/csv', build: buildReportCsv, any: true },
    session: { name: 'authenticite-session.json', type: 'application/json', build: () => JSON.stringify(AC.session.serialise(state)), any: true }
  };
  function pairs() { const keys = currentKeys(); return exported().map(it => ({ entry: entryOf(it), key: keys[it.i] })); }
  const styled = f => AC.exporter.list(exported().map(entryOf), f.style);
  function download(text, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /** Formatted references keep their italics when pasted into Word or Google Docs. */
  async function copyText(text, rich) {
    const plain = rich ? AC.exporter.toPlain(text) : text;
    try {
      if (rich && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([plain], { type: 'text/plain' }), 'text/html': new Blob([text.split('\n').map(l => `<p>${AC.exporter.toHtml(l)}</p>`).join('')], { type: 'text/html' }) })]);
      else await navigator.clipboard.writeText(plain);
    } catch (_) { const ta = document.createElement('textarea'); ta.value = plain; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  }
  const nothing = f => { if (f.any ? state.items.length : exported().length) return false; toast(state.items.length ? 'Nothing matches this export choice yet' : 'Nothing to export yet'); return true; };
  el.copy.addEventListener('click', async () => {
    const f = FORMATS[el.exportAs.value]; if (nothing(f)) return;
    await copyText(f.style ? styled(f).join('\n') : f.build(), !!f.style); toast('Copied');
  });
  el.download.addEventListener('click', () => {
    const f = FORMATS[el.exportAs.value]; if (nothing(f)) return;
    download(f.style ? AC.exporter.toPlain(styled(f).join('\r\n')) : f.build(), f.name, f.type); toast(`${f.name} downloaded`);
  });
  el.print.addEventListener('click', () => {
    if (!state.items.length) { toast('Nothing to print yet'); return; }
    $('printReport').innerHTML = AC.report.html({ items: state.items, cite: state.cite, dups: state.dups, stats: stats(), entryOf, matched, wrong, statusOf, src: SRC, now: new Date() });
    document.body.classList.add('printing');
    window.print();
  });
  window.addEventListener('afterprint', () => { document.body.classList.remove('printing'); $('printReport').innerHTML = ''; });

  // ── Input ─────────────────────────────────────────────────────────────────
  function updateCount() {
    const v = el.input.value, bib = AC.bibfile.looksLikeBib(v), n = !v.trim() ? 0 : bib ? AC.bibfile.parseBib(v).entries.length : AC.splitReferences(v).length;
    el.count.textContent = bib ? `${n} .bib entr${n === 1 ? 'y' : 'ies'} detected — your citation keys will be kept` : `${n} reference${n === 1 ? '' : 's'} detected`;
    LS.set('ac-draft', el.input.value);
  }
  let t; el.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(updateCount, 250); });
  el.input.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });
  el.convert.addEventListener('click', run);
  el.sample.addEventListener('click', () => { el.input.value = SAMPLE; updateCount(); });
  el.clear.addEventListener('click', () => {
    if (state.running) return;
    el.input.value = ''; state.items = []; state.cite = null; state.dups = []; AC.session.clear(); clearTimeout(saveTimer); showBibErrors([]); fileStatus('', ''); renderInsights(); renderResume(); el.results.classList.add('hidden'); el.err.classList.add('hidden'); updateCount(); el.input.focus();
  });
  const fileStatus = (tone, html) => { el.fileStatus.hidden = !html; el.fileStatus.className = 'file-status ' + tone; el.fileStatus.innerHTML = html; };
  let reading = 0;
  /** Reads a chosen or dropped file and starts the check, saying at every step what is happening. */
  async function readFile(f) {
    if (!f) return;
    const me = ++reading, name = `<b>${esc(f.name)}</b>`;         // a second file chosen meanwhile takes over
    el.err.classList.add('hidden');
    fileStatus('busy', `<span class="spin">◌</span> Reading ${name}…`);
    if (state.running) { state.ctl.abort(); while (state.running) await new Promise(r => setTimeout(r, 50)); }
    try {
      if (/\.json$/i.test(f.name)) {
        let data; try { data = JSON.parse(await f.text()); } catch (_) { throw new Error('That JSON file could not be read.'); }
        openSession(AC.session.restore(data)); saveSoon(); fileStatus('ok', `✓ Opened ${name}`); return;
      }
      const res = await AC.files.extractText(f, (i, n) => { if (me === reading) fileStatus('busy', `<span class="spin">◌</span> Reading ${name}: page ${i} of ${n}…`); });
      if (me !== reading) return;
      el.input.value = res.text; updateCount();
      const n = AC.bibfile.looksLikeBib(res.text) ? AC.bibfile.parseBib(res.text).entries.length : AC.splitReferences(res.text).length;
      const what = `${name}${res.pages ? `, ${res.pages} page${res.pages === 1 ? '' : 's'}` : ''}`;
      if (!n) { fileStatus('bad', `Read ${what}, but found no reference list in it. The text is in the box above: delete everything except the references, then press Convert &amp; Verify.`); return; }
      fileStatus('ok', `✓ Read ${what}: ${n} reference${n === 1 ? '' : 's'} found. Checking them now.`);
      run();
    } catch (e) { if (me === reading) fileStatus('bad', `Could not read ${name}. ${esc(e.message || 'Unknown error.')}`); }
  }
  el.fileBtn.addEventListener('click', () => el.file.click());
  el.file.addEventListener('change', () => { const f = el.file.files[0]; el.file.value = ''; readFile(f); });
  // Drop a file anywhere on the page. Without this, missing the box makes the browser open the PDF and leave the site.
  const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
  ['dragover', 'dragenter'].forEach(n => window.addEventListener(n, e => { if (hasFile(e)) { e.preventDefault(); el.input.classList.add('drag'); } }));
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) el.input.classList.remove('drag'); });
  window.addEventListener('drop', e => { el.input.classList.remove('drag'); if (hasFile(e)) { e.preventDefault(); readFile(e.dataTransfer.files[0]); } });
  window.addEventListener('beforeunload', e => { if (state.running) { e.preventDefault(); e.returnValue = ''; } });

  // ── Init ──────────────────────────────────────────────────────────────────
  /** Show a saved check again: from this browser after a refresh, or from a session file. */
  function openSession(s) {
    Object.assign(state, { items: s.items, text: s.text, preamble: s.preamble, skipped: s.skipped, own: s.own, filter: 'all', openCards: {} });
    el.input.value = s.text;
    state.cite = AC.bibfile.looksLikeBib(s.text) ? null : AC.citations.check(AC.prepareInput(s.text).body, state.items);
    rebuildAnalysis();
    el.results.classList.toggle('hidden', !state.items.length);
    renderAll(); renderInsights(); renderResume(); updateCount();
  }

  loadSettings();
  el.input.value = LS.get('ac-draft', '') || '';
  const saved = AC.session.load();
  if (saved && saved.items.length) { const draft = el.input.value; openSession(saved); if (draft && draft !== saved.text) { el.input.value = draft; } toast('Your last check was restored'); }
  updateCount();
  window.AC.ui = { state, run, buildBib, buildReportCsv, entryOf, FORMATS };
})();
