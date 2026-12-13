const W = require("../lib/wiki.js");
const assert = require("assert");
// Synthetic article (invented text) shaped like the API's plain-text extract.
const article = `Harbor Shadows is a 1987 American thriller film directed by Ann Novak.

== Plot ==
In 1985, Dr. Marcus Vell arrives in the U.S. port town of Gull Cove with his daughter Pip. Vell's boat is wrecked by a storm on its first night in the harbor.
"Doc" Hal Brenner, a retired diver, tells him the harbor is cursed. The next morning, Pip finds a strange shadow under the pier.

Meanwhile Sheriff Ada Kowalski investigates.

== Cast ==
Tom Reyes as Dr. Marcus Vell, a marine biologist
Lily Park as Pip Vell
Gene Ortiz as Hal "Doc" Brenner
June Mays as Sheriff Ada Kowalski
Extra Person as Waitress

== Production ==
Filming took place in Maine.`;
const movie = { title: "Harbor Shadows", year: 1987, director: "Novak", altTitles: [], redact: [], keep: [] };
const res = W.extract(article, movie, { article: "Harbor Shadows", url: "https://example/x" });
assert.ok(res.ok, res.reason);
console.log(res.sentences);
assert.strictEqual(res.sentences.length, 5);
assert.ok(res.sentences[0].includes("U.S. port town"));
console.log("characters", res.characters, "actors", res.actors);
const R = W.buildRedactor(movie, res);
const show = segs => segs.map(s => s.r !== undefined ? "█".repeat(Math.min(8, s.r.length)) + (s.s || "") : s.t).join("");
for (const s of res.sentences) console.log(" >", show(W.redact(s, R)));
console.log("suspects:", W.suspects(res.sentences, R));
const out = res.sentences.map(s => show(W.redact(s, R))).join(" ");
for (const bad of ["Marcus", "Vell", "Pip", "Brenner", "Doc", "Kowalski", "Harbor", "harbor", "Shadows"]) assert.ok(!new RegExp("\\b" + bad + "\\b").test(out), "leaked " + bad);
assert.ok(out.includes("Dr. ") && out.includes("Sheriff "), "honorifics stay visible");
// no plot section / wrong year
assert.ok(!W.extract("Harbor is a town.\n== History ==\nx", movie).ok);
assert.ok(!W.extract("Harbor Shadows is a 1999 film.\n== Plot ==\nx.", movie).ok);
// validation
assert.deepStrictEqual(W.validateMovie({ id: "x-1987", title: "X", year: 1987, decade: "1980s", director: "Y" }), []);
assert.ok(W.validateMovie({ id: "Bad Id", title: "", year: 87 }).length >= 3);
// fetchMovie with a fake fetch: first candidate missing, second works
(async () => {
  const calls = [];
  const fake = async url => { calls.push(decodeURIComponent(url)); const isFilm = url.includes("1987%20film") || url.includes("1987+film");
    return { ok: true, json: async () => ({ query: { pages: [isFilm ? { title: "Harbor Shadows (1987 film)", fullurl: "https://en.wikipedia.org/wiki/Harbor_Shadows_(1987_film)", extract: article } : { missing: true }] } }) }; };
  const r = await W.fetchMovie(movie, fake);
  assert.strictEqual(r.article, "Harbor Shadows (1987 film)");
  console.log("fetchMovie ok after", calls.length, "call(s)");
  console.log("ALL TESTS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
