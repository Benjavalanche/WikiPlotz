// When an old saved plot is asked for: hosts with background work answer from it at once, others fetch first.
const assert = require("assert");
const { createApi } = require("../lib/api.js");

const movie = { id: "jaws-1975", title: "Jaws", year: 1975, director: "Steven Spielberg", fallback: ["A summary."] };
const saved = { source: "wikipedia", article: "Jaws (film)", sentences: ["The saved plot."], characters: [], actors: [], fetchedAt: "2020-01-01T00:00:00.000Z" };
const page = { query: { pages: [{ title: "Jaws (film)", fullurl: "u", extract: "Jaws is a 1975 film.\n\n== Plot ==\nThe new plot. It has two sentences.\n" }] } };

function setup(plot, { background, fail } = {}) {
  const s = { plot, fetches: 0, jobs: [] };
  s.api = createApi({ getMovie: async () => movie, getPlot: async () => s.plot, putPlot: async (id, d) => { s.plot = d; } }, {
    adminKey: "k", background: background ? p => s.jobs.push(p) : undefined,
    fetch: async () => { s.fetches++; if (fail) throw new Error("offline"); return { ok: true, status: 200, json: async () => page }; }
  });
  s.get = async () => (await s.api.handle("GET", "/api/plot", { id: movie.id })).body;
  return s;
}

(async () => {
  let s = setup(saved, { background: true }), r = await s.get();
  assert.strictEqual(r.sentences[0], "The saved plot.", "answers from the saved copy");
  assert.strictEqual(s.jobs.length, 1); await s.jobs[0];
  assert.strictEqual((await s.get()).sentences[0], "The new plot.", "refreshed for the next player");
  assert.strictEqual(s.jobs.length, 1, "a fresh copy isn't fetched again");

  s = setup(saved, { background: true, fail: true }); await s.get(); await s.jobs[0];
  assert.strictEqual(s.plot, saved, "a failed refresh keeps the saved copy and doesn't throw");

  s = setup(saved, { background: true }); r = (await s.api.handle("POST", "/api/admin/refresh", { id: movie.id }, null, { auth: "Bearer k" })).body;
  assert.strictEqual(r.sentences[0], "The new plot.", "the admin's refresh waits for the new copy"); assert.strictEqual(s.jobs.length, 0);

  s = setup(null, { background: true }); assert.strictEqual((await s.get()).sentences[0], "The new plot.", "nothing saved, so it has to wait");
  s = setup(saved); assert.strictEqual((await s.get()).sentences[0], "The new plot.", "no background work: fetch first");
  s = setup(saved, { fail: true }); assert.strictEqual((await s.get()).sentences[0], "The saved plot.");
  console.log("REFRESH TESTS PASSED");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
