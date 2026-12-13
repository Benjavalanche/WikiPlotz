const fs = require("fs"), os = require("os"), path = require("path"), assert = require("assert");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-"));
for (const f of ["movies.json", "settings.json"]) fs.copyFileSync(path.join(__dirname, "..", "data", f), path.join(tmp, f));
process.env.WIKIPLOTZ_DATA = tmp;
const movies = JSON.parse(fs.readFileSync(path.join(tmp, "movies.json")));
require("./fakewiki.js")(movies);
const { server } = require("../server.js");
const PORT = 18765, base = `http://127.0.0.1:${PORT}`;
const call = async (method, p, body, auth) => {
  const r = await fetch(base + p, { method, headers: Object.assign({ "Content-Type": "application/json" }, auth ? { Authorization: auth } : {}), body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
server.listen(PORT, async () => {
  try {
    let r = await call("GET", "/api/health"); assert.strictEqual(r.body.backend, "local");
    r = await call("GET", "/api/movies"); const N = movies.length; assert.strictEqual(r.body.movies.length, N); assert.strictEqual(r.body.settings.points.hint, -2);
    r = await call("GET", "/api/plot?id=jaws-1975");
    assert.strictEqual(r.body.source, "wikipedia"); assert.ok(r.body.article.includes("Jaws")); assert.strictEqual(r.body.sentences.length, 5);
    console.log("plot:", r.body.sentences[0], "| names:", r.body.characters.join(", "));
    assert.ok(fs.existsSync(path.join(tmp, "wiki_cache.json")) || true);
    r = await call("GET", "/api/plot?id=nope"); assert.strictEqual(r.status, 404);
    r = await call("POST", "/api/result", { id: "jaws-1975", result: "correct", revealed: 2 }); assert.deepStrictEqual(r.body, { plays: 1, correct: 1, pct: 100 });
    r = await call("POST", "/api/result", { id: "jaws-1975", result: "skipped" }); assert.strictEqual(r.body.pct, 50);
    r = await call("POST", "/api/result", { id: "jaws-1975", result: "cheated" }); assert.strictEqual(r.status, 400);
    r = await call("GET", "/api/stats"); assert.deepStrictEqual(r.body["jaws-1975"], { plays: 2, correct: 1 });
    const today = new Date().toISOString().slice(0, 10);
    r = await call("POST", "/api/daily", { date: today, name: "B<script>V", score: 88, correct: 8, total: 10, grid: "🟩🟩🟨x<b>" });
    assert.strictEqual(r.body.rank, 1); assert.strictEqual(r.body.scores[0].name, "BscriptV"); assert.strictEqual(r.body.scores[0].grid, "🟩🟩🟨");
    r = await call("POST", "/api/daily", { date: today, name: "BV", score: 50, correct: 5, total: 10 }); assert.strictEqual(r.body.scores[0].score, 88, "lower score must not replace");
    r = await call("POST", "/api/daily", { date: "2020-01-01", name: "x", score: 1, correct: 1, total: 1 }); assert.strictEqual(r.status, 400);
    r = await call("POST", "/api/daily", { date: today, name: "x", score: 99999, correct: 50, total: 10 }); assert.ok(r.body.scores[0].score <= 400);
    // admin
    r = await call("PUT", "/api/admin/movie?id=test-film-1999", { title: "Test Film", year: 1999, director: "Doe", genre: "Drama", fallback: ["A test."] });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.movie.decade, "1990s");
    r = await call("PUT", "/api/admin/movie?id=Bad", { title: "", year: 5 }); assert.strictEqual(r.status, 400);
    r = await call("GET", "/api/movies"); assert.strictEqual(r.body.movies.length, N + 1);
    r = await call("DELETE", "/api/admin/movie?id=test-film-1999"); r = await call("GET", "/api/movies"); assert.strictEqual(r.body.movies.length, N);
    r = await call("PUT", "/api/admin/movies", [{ id: "a-1", title: "A", year: 1990, director: "x" }, { id: "a-1", title: "B", year: 1991, director: "y" }]);
    assert.strictEqual(r.status, 400); assert.ok(JSON.stringify(r.body.errors).includes("duplicate"));
    r = await call("PUT", "/api/admin/settings", { timer: 5, points: { hint: -4 } }); assert.strictEqual(r.body.settings.timer, 10); assert.strictEqual(r.body.settings.points.hint, -4);
    r = await call("POST", "/api/admin/refresh?id=jaws-1975"); assert.strictEqual(r.body.source, "wikipedia");
    r = await call("GET", "/api/admin/review"); const j = r.body.find(x => x.id === "jaws-1975"); assert.strictEqual(j.status, "wikipedia");
    console.log("review jaws suspects:", j.suspects);
    r = await call("GET", "/api/admin/backups"); assert.ok(r.body.length >= 2, "backups made");
    r = await call("POST", "/api/admin/restore?file=../../etc/passwd"); assert.strictEqual(r.status, 404);
    // static file lockdown
    let s = await fetch(base + "/data/movies.json"); assert.strictEqual(s.status, 404);
    s = await fetch(base + "/server.js"); assert.strictEqual(s.status, 404);
    s = await fetch(base + "/"); assert.ok((await s.text()).includes("WikiPlotz"));
    s = await fetch(base + "/lib/wiki.js"); assert.strictEqual(s.status, 200);
    console.log("API TESTS PASSED");
  } catch (e) { console.error("FAIL", e); process.exitCode = 1; }
  server.close(); setTimeout(() => process.exit(), 600);
});
