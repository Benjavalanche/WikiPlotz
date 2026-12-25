// Every film gets a poster, and a hidden poster never contains the answer.
const P = require("../lib/poster.js");
const assert = require("assert");
const fs = require("fs"), path = require("path");
const movies = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "movies.json"), "utf8"));
const all = { genre: true, year: true, director: true, title: true };
const esc = s => s.replace(/&/g, "&amp;").replace(/'/g, "&#39;");
for (const m of movies) {
  assert.ok(P.GENRES[m.genre], `no poster style for genre "${m.genre}" (${m.title})`);
  const hidden = P.svg(m, { genre: true, year: true, director: true }), shown = P.svg(m, all);
  assert.ok(!/NaN|undefined|Infinity/.test(shown + hidden), m.title);
  const words = [...hidden.matchAll(/<text[^>]*>([^<]*)</g)].map(x => x[1]);
  assert.deepStrictEqual(words, [String(m.year), esc("Directed by " + m.director)], "only the known facts: " + m.title);
  assert.ok(hidden.includes('aria-label="Poster with the title blacked out"'), m.title);
  assert.ok(!P.svg(m, {}).includes("<text"), "nothing given away at the start: " + m.title);
  assert.ok(shown.includes(`aria-label="Poster for ${esc(m.title)}"`), m.title);
  for (const l of P.setTitle(m.title)) assert.ok(l.size >= 6.5 && l.y < 284, `title does not fit: ${m.title} ${JSON.stringify(l)}`);
  const strip = s => s.replace(/wp\d+/g, "");
  assert.strictEqual(strip(P.svg(m, all)), strip(shown), "same film, same poster");
}
for (const [g, s] of Object.entries(P.GENRES)) { for (const p of s.pics) assert.ok(P.PICS[p], g + " " + p); for (const c of s.inks) assert.strictEqual(c.length, 5, g); }
assert.ok(P.svg({ id: "x", title: "New <Film> & Co", year: 2020, director: "A", genre: "Something else" }, all).includes("NEW &lt;FILM&gt;"), "unknown genre, escaped title");
console.log(`POSTER TESTS PASSED (${movies.length} films)`);
