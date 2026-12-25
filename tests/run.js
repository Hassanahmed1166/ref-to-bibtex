// Command-line runner:  deno run --allow-read --allow-net tests/run.js [live]
// Same tests as tests/index.html; "live" also runs tests/live.js against the real databases.
const root = new URL('../', import.meta.url);
const out = { textContent: '' };
globalThis.window = globalThis;
globalThis.document = { getElementById: () => out, addEventListener() {} };
const load = async f => (0, eval)(await Deno.readTextFile(new URL(f, root)));
for (const f of ['parser', 'preprint', 'bibtex', 'match', 'diff', 'lookup', 'bibfile', 'export', 'citations', 'analysis', 'session', 'files']) await load(`js/${f}.js`);
await load('tests/tests.js');
console.log(out.textContent.split('\n').filter(l => !l.startsWith('PASS')).join('\n').trim());
if (Deno.args[0] === 'live') { await load('tests/live.js'); await globalThis.liveTests(Deno.args.slice(1)); }
Deno.exit(globalThis.__results.fail ? 1 : 0);
