// Article source -> plot, cast and redaction. Invented article text in Wikipedia's markup.
const W = require("../lib/wiki.js");
const assert = require("assert");
const movie = { title: "Harbor Shadows", year: 1987, director: "Novak", altTitles: [], redact: ["Obi-Wan"], keep: [] };
const page = (cast, plot) => ({ title: "Harbor Shadows", fullurl: "https://example/x", revisions: [{ slots: { main: { content: `<!-- note -->{{Infobox film
| name     = Harbor Shadows
| starring = {{Plainlist|
* [[Tom Reyes]]
* [[Lily Park (actress)|Lily Park]]{{efn|A note.}}
* Gene Ortiz (credited as [[Gene O.]])
}}
| music    = Someone
}}
'''''Harbor Shadows''''' is a 1987 American [[thriller film]] directed by [[Ann Novak]].<ref name="a">{{cite web|title=X}}</ref>

==Plot==
${plot || `[[File:Pier.jpg|thumb|The [[pier]] scene]]Dr. Marcus Vell ([[Tom Reyes]]) moves {{convert|5|mi}} up the coast.<ref>Note</ref> The Vells meet ''Obi-Wan'' at the pier&nbsp;at dawn.`}

==Production==
Filming began in Maine.
${cast}

==Reception==
Critics saw Zed as Nobody.` } } }] });
const names = p => W.pageResult(p, movie).characters;

// four ways articles write a cast list
const list = "===Casting===\n* [[Tom Reyes]] as Dr. Marcus Vell, a biologist\n* Lily Park as Pip";
const templated = "==Cast==\n{{Cast listing|\n* [[Tom Reyes]] as Dr. Marcus Vell\n* Lily Park as [[Pip (name)|Pip]]\n}}";
const table = '===Cast===\n{| class="wikitable"\n! Actor\n! Role\n|-\n| {{sortname|Tom|Reyes}}\n| Dr. Marcus Vell\n|-\n| Lily Park || Pip\n|}';
const nested = "==Cast==\n===Main===\n* Tom Reyes as Dr. Marcus Vell\n===Supporting===\n* Lily Park as Pip";
for (const [k, c] of Object.entries({ list, templated, table, nested })) assert.deepStrictEqual(names(page(c)), ["Dr. Marcus Vell", "Pip"], k);

const r = W.pageResult(page(list), movie);
assert.deepStrictEqual(r.sentences, ["Dr. Marcus Vell (Tom Reyes) moves 5 miles up the coast.", "The Vells meet Obi-Wan at the pier at dawn."]);
assert.deepStrictEqual(r.actors, ["Tom Reyes", "Lily Park", "Gene Ortiz"], "actors come from the infobox, without notes");
assert.strictEqual(r.url, "https://example/x");

const R = W.buildRedactor(movie, r);
const hidden = s => W.redact(s, R).filter(x => x.r !== undefined).map(x => x.r);
assert.deepStrictEqual(hidden(r.sentences[1]), ["Vells", "Obi-Wan"], "plural family names and hyphenated names from the film's own list");
assert.deepStrictEqual(W.suspects(r.sentences, R), [], "nothing hidden is reported as visible");

assert.strictEqual(W.pageResult({ title: "x", missing: true }, movie), null);
assert.strictEqual(W.pageResult(page(list), { title: "Harbor Shadows", year: 1950 }).ok, false, "wrong year");

(async () => {
  let calls = 0;
  await assert.rejects(W.fetchMovie(movie, async () => { calls++; return { ok: false, status: 429 }; }), /limiting/);
  assert.strictEqual(calls, 1, "stops asking when Wikipedia says to slow down");
  console.log("SOURCE TESTS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
