# Changelog

Versions follow *major.minor.patch*: major for a new generation of the tool, minor for new features, patch for fixes.
The current number is set in one place, `js/theme.js`, and shown in the footer of every page.

## 6.0.1 — 25 December 2026

- Fixed: a DOI on its own line, common in text copied from PDFs, was read as a separate reference instead of the end of the one above.
- Fixed: arXiv, SSRN and other links listed one per line were joined together.
- Fixed: choosing a file while a check was running did nothing. The running check now stops and the new file is read.
- Uploading a file now says what is happening at each step and starts the check by itself.
- A file can be dropped anywhere on the page.
- Fixed: a numbered reference was cut in two by a blank line, common at page breaks in PDFs.
- PDF and Word reading has a second download address in case the first is blocked.
- A new release no longer mixes with files the browser has cached.

## 6.0.0 — 25 December 2026

AuthentiCite now checks the whole paper, not only its reference list.

**Added**
- In-text citation check: references never cited, citations with no reference, years that disagree, gaps and repeats in the numbering. Works for numbered and author–year styles.
- `.bib` libraries as input. Citation keys, macros, comments and fields that need no correction are written back unchanged.
- "What differs from the record", field by field, with a choice between the record's value and your own.
- Preprints recognised from a DOI, link or id: arXiv (old and new ids), SSRN, bioRxiv/medRxiv, Research Square, Preprints.org, ChemRxiv, TechRxiv, OSF, Authorea.
- Check for the version published since, with one click to cite it instead of the preprint.
- DataCite (arXiv, Zenodo) and Europe PMC (PubMed) as sources; PubMed ids are understood.
- Duplicate detection and list statistics.
- Abstract, the sentences where your paper cites the work, and a free full-text link beside each reference.
- Export as RIS, CSL-JSON, and APA 7, IEEE or Vancouver lists; printable report.
- The last check survives a refresh, and can be saved to and opened from a session file. A cancelled check can be continued.
- Command-line tests, and live checks against the real databases.

**Fixed**
- A retraction reported by one database was lost when another database returned the same paper.
- Crossref was called faster than it allows, which caused many "did not respond" results. The limits are now respected; adding an e-mail in *Options* makes lookups about three times faster.
- "Not found" is no longer reported when the main database did not answer. The reference is marked *Lookup failed* instead.
- A similar title by different authors no longer counts as a possible match.
- DOIs containing brackets, such as `10.1016/S0140-6736(97)11096-0`, were cut short.
- The audit table could be opened by Excel as formulas if a reference began with `=`, `+`, `-` or `@`.

**Changed**
- Conference papers without a DOI, such as NeurIPS, are confirmed through their arXiv record. The tool says that the venue itself is unconfirmed.
- The Privacy page lists the new services and explains saved checks.

## 5.2.0 — 14 October 2026

- PDF and Word upload, read entirely in the browser.
- Privacy page.
- New look: light and dark themes, animations, linked highlighting between your text and the BibTeX, keyboard review (J / K / A / R / E).
- Fixed: the main buttons were unreadable on hover.

## 5.1.0 — 14 October 2026

- Paste a whole manuscript; the References section is found and cleaned of page numbers, headers and line-break hyphens.
- Books and reports through ISBN, Open Library and Google Books.
- Flags for DOIs that are not registered or that belong to another work, and for retracted work.
- "Confirmed by" evidence, needs-attention-first order and the audit table (`.csv`).

## 5.0.0 — 6 October 2026

- Rewritten as separate modules, with parsers for every offered style.
- Side-by-side review of each reference and its BibTeX: accept, reject, edit, retry, pick another match.
- Matching on title, authors and year instead of title alone. "Fake" labels replaced by *Verified*, *Check this* and *Not found*.
- LaTeX-safe BibTeX with unique citation keys.
- The contact form, which only pretended to send, now opens a GitHub issue.

## 4.0 — 2 May 2026

- Multi-strategy search across Crossref, Semantic Scholar and OpenAlex.
