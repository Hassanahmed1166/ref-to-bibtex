# AuthentiCite — check your references, get clean BibTeX

Upload a paper or paste its references. AuthentiCite checks each one against scholarly databases, shows it **side by side**
with the matching record, and tells you what is wrong, missing, duplicated, retracted or since published.
Runs entirely in the browser (static files, no backend). The only network traffic is lookups to public
scholarly databases (listed below).

**Live:** https://hassanahmed1166.github.io/ref-to-bibtex/ · **Version 6.0.1** (25 December 2026) · [What changed](CHANGELOG.md)

## New in version 6

- Checks citations in the text against the reference list
- Reads and corrects `.bib` libraries without changing your citation keys
- Shows which fields differ from the record, and lets you choose
- Finds the published version of arXiv, SSRN and bioRxiv preprints
- Covers arXiv and PubMed; exports RIS, CSL-JSON, APA, IEEE and Vancouver
- Keeps your check after a refresh

Full history: [CHANGELOG.md](CHANGELOG.md).

## How to use it

1. Upload a PDF, Word or `.bib` file, or paste references. Upload the whole paper if you want the in-text citation check.
2. Press **Convert & Verify**. Adding your e-mail under *Options* makes this about three times faster.
3. Read the four cards at the top: citations in the text, duplicates, preprints, statistics.
4. Go through the rows marked *Check this*, *Not found* or *fields differ*. Accept, reject, edit, or pick another match.
5. Choose a format and download, or print the report.

## What it does

**Give it** pasted references in any style, a whole paper (PDF, DOCX or text), a `.bib` library, or bare DOIs and arXiv / SSRN / bioRxiv links.

**For each reference**
- finds the matching database record and scores it on title, authors and year
- lists what differs ("your text says 2014, the record says 2015") with a one-click choice between the record's value and yours
- flags retractions (Crossref / Retraction Watch and OpenAlex), DOIs that do not exist, and DOIs that belong to another paper
- recognises preprints from a DOI, link or id (arXiv old and new ids, SSRN, bioRxiv/medRxiv, Research Square, Preprints.org, ChemRxiv, TechRxiv, OSF, Authorea) and looks for the version published since, with one click to cite that instead
- shows the abstract next to the sentences where your paper cites it, plus a free full-text link when there is one

**For the whole paper**
- references never cited, citations with no reference, years that disagree, gaps and repeats in the numbering
- duplicates, including a preprint and its published version
- share with a DOI, age, free to read, preprints, self-citations

**Get back** BibTeX, RIS, CSL-JSON, APA 7 / IEEE / Vancouver lists, an audit table (`.csv`), a printable report, or a session file to continue on another computer. The last check is also restored after a refresh.

### `.bib` libraries
Citation keys never change. Fields that are not corrected are written back exactly as they were, including macros, comments and unknown fields. An uncertain match leaves the entry untouched until you accept it, and entries that cannot be read are copied through.

### Statuses

| Status | Meaning |
|---|---|
| **Verified** | A record matched on title, authors and year |
| **Check this** | A plausible record was found but something important differs, or it was retracted |
| **Not found** | No record matched. It may be a book, report, web page or unindexed source, or may not exist |
| **Lookup failed** | The main databases did not answer, so nothing can be concluded. Retry |

## Databases

| Service | Used for |
|---|---|
| Crossref | articles, conference papers, SSRN, bioRxiv; retraction notices |
| OpenAlex | second opinion, retraction status, abstracts, free full text |
| DataCite | arXiv, Zenodo, repositories; links from arXiv papers to their published version |
| Europe PMC | PubMed, abstracts |
| Semantic Scholar | last resort (often rate-limits browsers) |
| Open Library, Google Books | books |
| doi.org | does this DOI exist at all |

arXiv's own API and DBLP cannot be called from a web page, so arXiv is reached through DataCite.

**Speed.** Crossref allows anonymous users one search per second, so expect roughly 3-8 seconds per reference. Adding your e-mail in *Options* raises the limit to three per second.

## Limitations

- Books, theses, reports and web pages are poorly covered and often come back as *Not found*.
- Conference papers without a DOI (NeurIPS, ICLR…) are confirmed through their arXiv record; the venue itself cannot be confirmed, and the tool says so. For the same reason it cannot tell that such a preprint was later published there.
- Superscript citation numbers are lost when text is extracted from PDF or Word, so the in-text check cannot run on those papers. Author–year matching uses the first author's surname and the year.
- Formatted references keep the title's original capitalisation and the full journal name; APA sentence case and Vancouver journal abbreviations are not applied.
- Whether a source supports your claim is for you to judge. The tool only puts the abstract and your sentence side by side.

## Project layout

```
index.html, about.html, suggestions.html, privacy.html
css/converter.css, css/polish.css, style.css
js/parser.js      splitting + local parsing          js/citations.js  in-text citation check
js/preprint.js    preprint servers, same-paper test   js/analysis.js   duplicates, statistics
js/lookup.js      database clients + resolver         js/export.js     APA/IEEE/Vancouver, RIS, CSL-JSON
js/match.js       candidate scoring, hints            js/bibfile.js    .bib reader and writer
js/diff.js        field-by-field differences          js/session.js    save / restore / session files
js/bibtex.js      BibTeX writer                       js/report.js     printable report
js/files.js       PDF / DOCX / text                   js/app.js        interface
tests/            tests.js (offline), live.js (real databases)
```

## Tests

```
deno run --allow-read tests/run.js                    offline tests
deno run --allow-read --allow-net tests/run.js live   also checks real references against the real databases
```
or serve the folder and open `tests/index.html`.

No build step: `python -m http.server` in the repo root and open <http://localhost:8000>.

## Privacy

A plain-language page is included: [privacy.html](privacy.html) (what is and isn't stored, which services see what, and a button to erase local data).

Reference details are sent only to the databases listed above; the body of a paper is never sent anywhere. Settings, your draft, your last check and usage counters stay in `localStorage`.
The optional e-mail is sent only to Crossref and OpenAlex, and the optional OpenAlex key only to OpenAlex.

## Credits

Made by **Hassan Ahmed** — [website](https://neurasec.github.io/NeuraSec/people/hassan-ahmed.html) · [GitHub](https://github.com/Hassanahmed1166) · [LinkedIn](https://www.linkedin.com/in/hassanahmed1166/).

Several ideas (cautious wording, book lookups, DOI checks, manuscript clean-up) come from [CiteVerify](https://github.com/cuihuash/citeverify).
Data: Crossref (with Retraction Watch), OpenAlex, DataCite, Europe PMC, Semantic Scholar, Open Library, Google Books.
PDF and Word reading: [PDF.js](https://mozilla.github.io/pdf.js/) and [Mammoth](https://github.com/mwilliamson/mammoth.js).

## License

MIT, see [LICENSE](LICENSE). Found a problem? [Open an issue](https://github.com/Hassanahmed1166/ref-to-bibtex/issues).
