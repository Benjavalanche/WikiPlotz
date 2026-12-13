// Run against a live Worker (wrangler dev): node test/worker.check.js http://localhost:18780 testkey
const assert = require("assert");
const [base, key] = process.argv.slice(2);
const call = async (method, p, body, auth) => {
  const r = await fetch(base + p, { method, headers: Object.assign({ "Content-Type": "application/json" }, auth ? { Authorization: "Bearer " + auth } : {}), body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
(async () => {
  let r = await call("GET", "/api/movies"); const N = r.body.movies.length; assert.ok(N > 300); console.log("movies:", r.body.movies.length);
  r = await call("GET", "/api/plot?id=jaws-1975"); console.log("plot source:", r.body.source, "| sentences:", r.body.sentences.length, "|", r.body.error || "");
  assert.ok(["wikipedia", "summary"].includes(r.body.source));
  r = await call("POST", "/api/result", { id: "jaws-1975", result: "correct", revealed: 1 }); assert.strictEqual(r.body.plays, 1);
  r = await call("POST", "/api/result", { id: "jaws-1975", result: "failed" }); assert.deepStrictEqual(r.body, { plays: 2, correct: 1, pct: 50 });
  r = await call("GET", "/api/stats"); assert.deepStrictEqual(r.body["jaws-1975"], { plays: 2, correct: 1 });
  const today = new Date().toISOString().slice(0, 10);
  r = await call("POST", "/api/daily", { date: today, name: "BV", score: 60, correct: 6, total: 10, grid: "🟩🟩" }); assert.strictEqual(r.body.rank, 1);
  r = await call("POST", "/api/daily", { date: today, name: "BV", score: 40, correct: 4, total: 10 }); assert.strictEqual(r.body.scores[0].score, 60);
  r = await call("POST", "/api/daily", { date: today, name: "BV", score: 90, correct: 9, total: 10 }); assert.strictEqual(r.body.scores[0].score, 90);
  r = await call("GET", "/api/daily?date=" + today); assert.strictEqual(r.body.scores.length, 1);
  r = await call("PUT", "/api/admin/movie?id=t-1999", { title: "T", year: 1999, director: "D" }); assert.strictEqual(r.status, 401, "no key, refused");
  r = await call("PUT", "/api/admin/movie?id=t-1999", { title: "T", year: 1999, director: "D" }, "wrong"); assert.strictEqual(r.status, 401);
  r = await call("GET", "/api/admin/check", null, key); assert.strictEqual(r.status, 200);
  r = await call("PUT", "/api/admin/movie?id=t-1999", { title: "T", year: 1999, director: "D", genre: "Drama" }, key); assert.strictEqual(r.status, 200);
  r = await call("GET", "/api/movies"); assert.strictEqual(r.body.movies.length, N + 1);
  r = await call("PUT", "/api/admin/movie?id=t-1999", { title: "T", year: 1999, director: "D", disabled: true }, key);
  r = await call("GET", "/api/movies"); assert.strictEqual(r.body.movies.length, N, "disabled hidden");
  r = await call("GET", "/api/movies?all=1"); assert.strictEqual(r.body.movies.length, N + 1);
  r = await call("DELETE", "/api/admin/movie?id=t-1999", null, key);
  r = await call("PUT", "/api/admin/settings", { timer: 45 }, key); assert.strictEqual(r.body.settings.timer, 45);
  r = await call("GET", "/api/movies"); assert.strictEqual(r.body.settings.timer, 45); assert.strictEqual(r.body.movies.length, N);
  const all = (await call("GET", "/api/movies?all=1")).body.movies;
  r = await call("PUT", "/api/admin/movies", all, key); assert.strictEqual(r.body.count, N, "bulk replace in batches");
  r = await call("GET", "/api/admin/review", null, key); assert.strictEqual(r.body.length, N);
  for (let i = 0; i < 6; i++) await call("POST", "/api/daily", { date: today, name: "x", score: 1, correct: 1, total: 1 });
  r = await call("POST", "/api/daily", { date: today, name: "x", score: 1, correct: 1, total: 1 }); assert.strictEqual(r.status, 429, "rate limited");
  let s = await fetch(base + "/"); const html = await s.text(); assert.ok(html.includes("WikiPlotz") && html.includes('"movies"'));
  console.log("WORKER CHECKS PASSED");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
