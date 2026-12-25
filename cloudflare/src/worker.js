// WikiPlotz on Cloudflare: static game from ../web plus the shared API on a D1 database.
import apiLib from "../../lib/api.js";
const { createApi } = apiLib;

function d1Store(db) {
  const one = async (sql, ...a) => db.prepare(sql).bind(...a).first();
  const all = async (sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
  const run = (sql, ...a) => db.prepare(sql).bind(...a).run();
  const parse = r => r ? JSON.parse(r.data) : null;
  const upsertMovie = m => db.prepare("INSERT INTO movies (id, year, title, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
    "ON CONFLICT(id) DO UPDATE SET year=?2, title=?3, data=?4, updated_at=?5").bind(m.id, m.year, m.title, JSON.stringify(m), new Date().toISOString());
  return {
    async getMovies() { return (await all("SELECT data FROM movies ORDER BY year, title")).map(parse); },
    async getMovie(id) { return parse(await one("SELECT data FROM movies WHERE id = ?1", id)); },
    async putMovies(list) {
      const keep = new Set(list.map(m => m.id));
      const gone = (await all("SELECT id FROM movies")).filter(r => !keep.has(r.id));
      const stmts = list.map(upsertMovie).concat(gone.map(r => db.prepare("DELETE FROM movies WHERE id = ?1").bind(r.id)));
      for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    },
    async putMovie(m) { await upsertMovie(m).run(); },
    async deleteMovie(id) { await run("DELETE FROM movies WHERE id = ?1", id); },
    async getSettings() { const r = await one("SELECT v FROM settings WHERE k = 'game'"); return r ? JSON.parse(r.v) : null; },
    async putSettings(s) { await run("INSERT INTO settings (k, v) VALUES ('game', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1", JSON.stringify(s)); },
    async getPlot(id) { return parse(await one("SELECT data FROM plots WHERE id = ?1", id)); },
    async putPlot(id, data) {
      if (!data) return void await run("DELETE FROM plots WHERE id = ?1", id);
      await run("INSERT INTO plots (id, data, fetched_at) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET data = ?2, fetched_at = ?3",
        id, JSON.stringify(data), data.fetchedAt || new Date().toISOString());
    },
    async recordResult(id, result, revealed) {
      const c = result === "correct" ? 1 : 0, s = result === "skipped" ? 1 : 0;
      return await one("INSERT INTO movie_stats (id, plays, correct, skipped, sentences) VALUES (?1, 1, ?2, ?3, ?4) " +
        "ON CONFLICT(id) DO UPDATE SET plays = plays + 1, correct = correct + ?2, skipped = skipped + ?3, sentences = sentences + ?4 " +
        "RETURNING plays, correct", id, c, s, c ? revealed : 0);
    },
    async getStats() {
      const out = {};
      for (const r of await all("SELECT id, plays, correct FROM movie_stats")) out[r.id] = { plays: r.plays, correct: r.correct };
      return out;
    },
    async getDaily(date, limit) {
      return all("SELECT player, name, score, correct, total, grid FROM daily_scores WHERE date = ?1 ORDER BY score DESC, created_at LIMIT ?2", date, limit);
    },
    async putDaily(r) {
      await run("INSERT INTO daily_scores (date, player, name, score, correct, total, grid, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) " +
        "ON CONFLICT(date, player) DO UPDATE SET name=?3, score=?4, correct=?5, total=?6, grid=?7, created_at=?8 WHERE ?4 > daily_scores.score",
        r.date, r.player, r.name, r.score, r.correct, r.total, r.grid, r.created_at);
    },
    async rateLimit(key, limit, windowSec) {
      const now = Math.floor(Date.now() / 1000);
      const r = await one("INSERT INTO rate (key, n, reset_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET " +
        "n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END RETURNING n",
        key, now + windowSec, now);
      return !r || r.n <= limit;
    }
  };
}

async function sha(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });

    const api = createApi(d1Store(env.DB), {
      backend: "cloudflare", adminKey: env.ADMIN_KEY || "",
      userAgent: env.WIKI_USER_AGENT || "WikiPlotz/3.0 (movie guessing game)",
      fetch: (u, init) => fetch(u, init),
      background: p => ctx.waitUntil(p)
    });
    if (!env.ADMIN_KEY && url.pathname.startsWith("/api/admin/"))
      return Response.json({ error: "ADMIN_KEY is not set on this Worker; run: npx wrangler secret put ADMIN_KEY" }, { status: 503 });

    let body = null;
    if (request.method === "POST" || request.method === "PUT") {
      try { const t = await request.text(); body = t ? JSON.parse(t) : null; }
      catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
    }
    const ip = request.headers.get("CF-Connecting-IP") || "";
    const salt = env.HASH_SALT || "wikiplotz";
    const player = await sha(salt + "|" + ip + "|" + (request.headers.get("User-Agent") || ""));
    const r = await api.handle(request.method, url.pathname, Object.fromEntries(url.searchParams), body,
      { ip: await sha(salt + ip), player, auth: request.headers.get("Authorization") || "" });
    return Response.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
  }
};
