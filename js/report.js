/**
 * report.js — the printable report ("Print report" → Save as PDF).
 */
(function (root) {
  'use strict';
  const AC = root.AC = root.AC || {};
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const LABEL = { verified: 'Verified', review: 'Check this', notfound: 'Not found', error: 'Could not be checked', pending: 'Not checked yet', fetching: 'Not checked yet' };

  function html({ items, cite, dups, stats: s, entryOf, matched, wrong, statusOf, src, now }) {
    const count = {}; items.forEach(it => { const k = LABEL[statusOf(it)]; count[k] = (count[k] || 0) + 1; });
    const n = i => `[${i + 1}]`, retracted = items.filter(it => matched(it) && it.result.entry.retracted), pub = items.filter(it => matched(it) && it.result.published);
    const li = (t, a) => (a.length ? `<h3>${t}</h3><ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>` : '');
    const name = it => { const e = matched(it) ? it.result.entry : it.parsed; return `${n(it.i)} ${esc((e.title || it.parsed.raw).slice(0, 110))}`; };

    const findings = [
      li('Retracted or withdrawn', retracted.map(name)),
      li('Preprints that have since been published', pub.map(it => `${name(it)} → ${esc([it.result.published.entry.journal || it.result.published.entry.booktitle, it.result.published.entry.year, it.result.published.entry.doi].filter(Boolean).join(', '))}`)),
      li('Duplicates', dups.map(d => `${d.items.map(n).join(', ')} — ${esc(d.why)}`)),
      cite && cite.mode !== 'none' ? li('Listed but never cited in the text', cite.uncited.map(i => name(items[i]))) : '',
      cite ? li('Cited in the text but not listed', cite.missing.map(m => `${esc(m.label)}: “${esc(m.context)}”`)) : '',
      cite ? li('Cited with a different year than listed', cite.yearMismatch.map(m => `${esc(m.label)}; the list has ${esc(m.listed)} (${m.refs.map(n).join(', ')})`)) : '',
      cite && cite.gaps.length ? `<h3>Numbers missing from the list</h3><p>${cite.gaps.map(g => `[${g}]`).join(', ')}</p>` : ''
    ].join('');

    const rows = items.map(it => {
      const r = it.result, st = statusOf(it), e = entryOf(it), bad = wrong(it);
      const notes = r ? r.flags.filter(f => f.level !== 'info').map(f => esc(f.text)) : [];
      return `<tr class="p-${st}"><td>${n(it.i)}</td><td><b>${LABEL[st]}</b>${matched(it) ? `<br>${Math.round(r.score * 100)}% match` : ''}${it.decision !== 'auto' ? `<br>${it.decision === 'accept' ? 'Accepted' : 'Rejected'} by reviewer` : ''}</td>
        <td><p>${esc(it.parsed.raw)}</p>${matched(it) ? `<p class="p-rec"><b>Record:</b> ${AC.exporter.toHtml(AC.exporter.format(e, 'apa'))}<br><small>Source: ${r.evidence.map(x => esc(src[x] || x)).join(', ')}</small></p>` : ''}
        ${bad.length ? `<p><b>Differs:</b> ${bad.map(x => `${esc(x.label)} “${esc(x.yours)}” → “${esc(x.record)}”${it.keep[x.field] ? ' (reviewer kept the original)' : ''}`).join('; ')}</p>` : ''}${notes.length ? `<ul>${notes.map(t => `<li>${t}</li>`).join('')}</ul>` : ''}</td></tr>`;
    }).join('');

    return `<h1>Reference check</h1>
      <p class="p-meta">${items.length} references · ${esc(now.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }))} · made with AuthentiCite${root.AC_VERSION ? ' ' + esc(root.AC_VERSION) : ''}</p>
      <p class="p-sum">${Object.entries(count).map(([k, v]) => `<span><b>${v}</b> ${k}</span>`).join('')}</p>
      <p>“Verified” means a database record agrees with the reference on title, authors and year. “Not found” does not mean a source is fake: books, reports, theses and web pages are often missing from these databases. Whether a source supports the claim it is cited for was not checked.</p>
      <h2>Findings</h2>${findings || '<p>No problems found across the list.</p>'}${cite && cite.note ? `<p>${esc(cite.note)}</p>` : ''}${cite && !cite.hasBody ? '<p>Citations in the text were not checked, because only the reference list was provided.</p>' : ''}
      <h2>The list at a glance</h2>
      <p>With a DOI: ${s.doiPct}% · published in the last 5 years: ${s.recentPct}% · median age: ${s.medianAge === null ? 'unknown' : s.medianAge + ' years'} · preprints: ${s.preprintPct}% · free to read: ${s.openPct}%${s.selfPct === null ? '' : ` · self-citations: ${s.selfPct}%`}</p>
      <h2>Every reference</h2><table><thead><tr><th>No.</th><th>Result</th><th>Reference</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  AC.report = { html };
  if (typeof module !== 'undefined' && module.exports) module.exports = AC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
