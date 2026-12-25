/* WikiPlotz API: one request handler shared by the local Node server (JSON files)
 * and the Cloudflare Worker (D1). Each host passes in a storage adapter.
 *
 * Public
 *   GET  /api/health                 -> { ok, backend, version, admin }
 *   GET  /api/movies                 -> { movies, settings }
 *   GET  /api/plot?id=ID             -> plot data (cached; fetched from Wikipedia when missing or stale)
 *   POST /api/result                 { id, result, revealed }  -> { plays, correct, pct }
 *   GET  /api/stats                  -> { ID: { plays, correct } }
 *   GET  /api/daily?date=YYYY-MM-DD  -> { date, scores: [...] }
 *   POST /api/daily                  { date, name, score, correct, total, grid }
 * Admin (Authorization: Bearer ADMIN_KEY when a key is configured)
 *   GET  /api/admin/check
 *   PUT  /api/admin/movies           [movie, ...]   (replace all)
 *   PUT  /api/admin/movie?id=ID      movie          (create or update)
 *   DELETE /api/admin/movie?id=ID
 *   PUT  /api/admin/settings         settings
 *   POST /api/admin/refresh?id=ID    re-fetch one plot from Wikipedia
 *   GET  /api/admin/review           per-movie plot status and possible unredacted names
 */
"use strict";
const W = require("./wiki.js");

const VERSION = "3.0";
const PLOT_MAX_AGE_DAYS = 60;
const DEFAULT_SETTINGS = {
  timer: 60, strikes: 3, streakBonus: 2, autocomplete: true, dailyCount: 10,
  points: { correct: 10, wrong: -2, skip: -7, hint: -2, more: -2, time: -2 }
};

function mergeSettings(s) {
  const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  if (!s || typeof s !== "object") return out;
  for (const k of ["timer", "strikes", "streakBonus", "dailyCount"]) if (Number.isFinite(s[k])) out[k] = Math.round(s[k]);
  if (typeof s.autocomplete === "boolean") out.autocomplete = s.autocomplete;
  if (s.points) for (const k of Object.keys(out.points)) if (Number.isFinite(s.points[k])) out.points[k] = Math.round(s.points[k]);
  out.timer = clamp(out.timer, 10, 600); out.strikes = clamp(out.strikes, 1, 10); out.dailyCount = clamp(out.dailyCount, 3, 30);
  return out;
}
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

function cleanMovie(m) {
  const arr = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : [];
  const out = {
    id: String(m.id || "").trim(), title: String(m.title || "").trim(), altTitles: arr(m.altTitles),
    year: parseInt(m.year, 10), director: String(m.director || "").trim(), genre: String(m.genre || "").trim(),
    redact: arr(m.redact), keep: arr(m.keep), fallback: arr(m.fallback), hint: String(m.hint || "").trim()
  };
  out.decade = Number.isInteger(out.year) ? `${Math.floor(out.year / 10) * 10}s` : "";
  if (m.wiki) out.wiki = String(m.wiki).trim();
  if (m.disabled) out.disabled = true;
  return out;
}

function todayUTC(offsetDays) {
  const d = new Date(Date.now() + (offsetDays || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

function createApi(store, opts) {
  const o = Object.assign({ backend: "local", adminKey: "", userAgent: "WikiPlotz/" + VERSION, fetch: globalThis.fetch }, opts || {});
  const J = (status, body) => ({ status, body });
  const isAdmin = auth => !o.adminKey || auth === "Bearer " + o.adminKey;

  async function getPlot(movie, force) {
    const cached = await store.getPlot(movie.id);
    const fresh = cached && cached.fetchedAt && (Date.now() - Date.parse(cached.fetchedAt)) < PLOT_MAX_AGE_DAYS * 86400000;
    if (cached && cached.source === "wikipedia" && fresh && !force) return cached;
    const refresh = async () => {
      const data = await W.fetchMovie(movie, o.fetch, { "User-Agent": o.userAgent, "Api-User-Agent": o.userAgent });
      await store.putPlot(movie.id, data);
      return data;
    };
    // An old copy is good enough to play with, so hosts that can work after answering refresh it then.
    if (cached && cached.source === "wikipedia" && !force && o.background) { o.background(refresh().catch(() => {})); return cached; }
    try {
      return await refresh();
    } catch (e) {
      if (cached && cached.source === "wikipedia") return cached;             // stale beats nothing
      return Object.assign(W.fallbackData(movie), { error: String(e.message || e) });
    }
  }

  async function handle(method, path, query, body, ctx) {
    ctx = ctx || {};
    const q = query || {};
    try {
      // ---------- public ----------
      if (path === "/api/health") return J(200, { ok: true, backend: o.backend, version: VERSION, admin: !o.adminKey ? "open" : "key" });

      if (path === "/api/movies" && method === "GET") {
        const movies = (await store.getMovies()).filter(m => q.all || !m.disabled);
        return J(200, { movies, settings: mergeSettings(await store.getSettings()) });
      }

      if (path === "/api/plot" && method === "GET") {
        const m = await store.getMovie(String(q.id || ""));
        if (!m) return J(404, { error: "unknown movie" });
        return J(200, await getPlot(m, false));
      }

      if (path === "/api/result" && method === "POST") {
        if (!(await store.rateLimit("res:" + (ctx.ip || "?"), 120, 60))) return J(429, { error: "slow down" });
        const b = body || {};
        const result = ["correct", "failed", "skipped"].includes(b.result) ? b.result : null;
        if (!result || !(await store.getMovie(String(b.id || "")))) return J(400, { error: "bad result" });
        const row = await store.recordResult(String(b.id), result, clamp(parseInt(b.revealed, 10) || 1, 1, 20));
        return J(200, { plays: row.plays, correct: row.correct, pct: row.plays ? Math.round(100 * row.correct / row.plays) : 0 });
      }

      if (path === "/api/stats" && method === "GET") return J(200, await store.getStats());

      if (path === "/api/daily" && method === "GET") {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(q.date || "") ? q.date : todayUTC();
        return J(200, { date, scores: await store.getDaily(date, 20) });
      }

      if (path === "/api/daily" && method === "POST") {
        if (!(await store.rateLimit("daily:" + (ctx.ip || "?"), 6, 60))) return J(429, { error: "slow down" });
        const b = body || {};
        const date = String(b.date || "");
        if (![todayUTC(-1), todayUTC(), todayUTC(1)].includes(date)) return J(400, { error: "that daily challenge is closed" });
        const name = String(b.name || "").replace(/[^\p{L}\p{N} _.\-']/gu, "").trim().slice(0, 16);
        if (!name) return J(400, { error: "pick a name" });
        const total = clamp(parseInt(b.total, 10) || 0, 1, 30);
        const correct = clamp(parseInt(b.correct, 10) || 0, 0, total);
        const score = clamp(parseInt(b.score, 10) || 0, -500, total * 40);
        const grid = String(b.grid || "").replace(/[^🟩🟨🟥⬛]/gu, "").slice(0, 60);
        const player = ctx.player || "anon";
        await store.putDaily({ date, player, name, score, correct, total, grid, created_at: new Date().toISOString() });
        const scores = await store.getDaily(date, 20);
        return J(200, { ok: true, date, scores, rank: scores.findIndex(s => s.player === player) + 1 || null });
      }

      // ---------- admin ----------
      if (path.startsWith("/api/admin/")) {
        if (!isAdmin(ctx.auth || "")) return J(401, { error: "admin key required" });

        if (path === "/api/admin/check") return J(200, { ok: true });

        if (path === "/api/admin/movies" && method === "PUT") {
          if (!Array.isArray(body)) return J(400, { error: "expected a list of movies" });
          const list = body.map(cleanMovie), errors = [], seen = new Set();
          list.forEach((m, i) => {
            const e = W.validateMovie(m);
            if (seen.has(m.id)) e.push("duplicate id");
            seen.add(m.id);
            if (e.length) errors.push({ index: i, id: m.id, title: m.title, errors: e });
          });
          if (errors.length) return J(400, { error: "validation failed", errors });
          await store.putMovies(list);
          return J(200, { ok: true, count: list.length });
        }

        if (path === "/api/admin/movie" && method === "PUT") {
          const m = cleanMovie(Object.assign({}, body, { id: body && body.id || q.id }));
          const e = W.validateMovie(m);
          if (e.length) return J(400, { error: "validation failed", errors: e });
          const prev = await store.getMovie(m.id);
          await store.putMovie(m);
          if (prev && (prev.wiki !== m.wiki || prev.title !== m.title || prev.year !== m.year)) await store.putPlot(m.id, null);
          return J(200, { ok: true, movie: m });
        }

        if (path === "/api/admin/movie" && method === "DELETE") {
          await store.deleteMovie(String(q.id || ""));
          return J(200, { ok: true });
        }

        if (path === "/api/admin/settings" && method === "PUT") {
          const s = mergeSettings(body);
          await store.putSettings(s);
          return J(200, { ok: true, settings: s });
        }

        if (path === "/api/admin/refresh" && method === "POST") {
          const m = await store.getMovie(String(q.id || ""));
          if (!m) return J(404, { error: "unknown movie" });
          const data = await getPlot(m, true);
          return J(200, data);
        }

        if (path === "/api/admin/review" && method === "GET") {
          const out = [];
          for (const m of await store.getMovies()) {
            const p = await store.getPlot(m.id);
            const R = W.buildRedactor(m, p || {});
            out.push({
              id: m.id, title: m.title, status: p && p.source === "wikipedia" ? "wikipedia" : "not fetched",
              article: p && p.article || "", sentences: p && p.sentences ? p.sentences.length : 0,
              suspects: p && p.sentences ? W.suspects(p.sentences, R) : [], issues: W.validateMovie(m)
            });
          }
          return J(200, out);
        }

        if (o.extraAdmin) { const r = await o.extraAdmin(method, path, q, body, ctx); if (r) return r; }
        return J(404, { error: "unknown admin route" });
      }

      return J(404, { error: "not found" });
    } catch (e) {
      return J(500, { error: String(e && e.message || e) });
    }
  }

  return { handle, getPlot };
}

module.exports = { createApi, mergeSettings, cleanMovie, DEFAULT_SETTINGS, VERSION, todayUTC };
