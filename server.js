// WikiPlotz local server: zero dependencies, Node.js 18+ only.
// Serves the game and runs the same API as the Cloudflare version, storing everything in ./data:
//   movies.json, settings.json   the database (timestamped backups in data/backups/, last 30 kept)
//   wiki_cache.json              plots fetched from Wikipedia
//   stats.json, daily.json       player results and daily leaderboard
// Run: node server.js   (or double-click start_wikiplotz.bat). Then open http://localhost:8765
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
require("./lib/certs.js");                        // before any request to Wikipedia
const { createApi, mergeSettings, DEFAULT_SETTINGS } = require("./lib/api.js");

const PORT = parseInt(process.env.PORT, 10) || 8765;
const ROOT = __dirname;
const DATA = process.env.WIKIPLOTZ_DATA || path.join(ROOT, "data");
const F = n => path.join(DATA, n);
const BACKUPS = path.join(DATA, "backups");
const ADMIN_KEY = process.env.ADMIN_KEY || "";   // optional: require a key even locally

fs.mkdirSync(BACKUPS, { recursive: true });

function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(F(name), "utf8")); } catch (e) { return fallback; }
}
function writeJson(name, obj, backup) {
  const file = F(name);
  if (backup && fs.existsSync(file)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const base = path.basename(name, ".json");
    fs.copyFileSync(file, path.join(BACKUPS, `${base}_${stamp}.json`));
    const old = fs.readdirSync(BACKUPS).filter(f => f.startsWith(base + "_")).sort();
    while (old.length > 30) { try { fs.unlinkSync(path.join(BACKUPS, old.shift())); } catch (e) { break; } }
  }
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1));
  fs.renameSync(tmp, file);
}

// In-memory copies, written through to disk.
let movies = readJson("movies.json", []);
let settings = mergeSettings(readJson("settings.json", DEFAULT_SETTINGS));
let cache = readJson("wiki_cache.json", {});
let stats = readJson("stats.json", {});
let daily = readJson("daily.json", {});
const rate = new Map();
const lazy = {};
function saveLater(name, getter) {            // batch frequent writes (stats, cache)
  clearTimeout(lazy[name]);
  lazy[name] = setTimeout(() => writeJson(name, getter(), false), 400);
}

const store = {
  async getMovies() { return movies; },
  async getMovie(id) { return movies.find(m => m.id === id) || null; },
  async putMovies(list) { movies = list; writeJson("movies.json", movies, true); },
  async putMovie(m) {
    const i = movies.findIndex(x => x.id === m.id);
    if (i >= 0) movies[i] = m; else movies.push(m);
    movies.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    writeJson("movies.json", movies, true);
  },
  async deleteMovie(id) { movies = movies.filter(m => m.id !== id); writeJson("movies.json", movies, true); },
  async getSettings() { return settings; },
  async putSettings(s) { settings = s; writeJson("settings.json", settings, true); },
  async getPlot(id) { return cache[id] || null; },
  async putPlot(id, data) { if (data) cache[id] = data; else delete cache[id]; saveLater("wiki_cache.json", () => cache); },
  async recordResult(id, result, revealed) {
    const r = stats[id] || (stats[id] = { plays: 0, correct: 0, skipped: 0, sentences: 0 });
    r.plays++; if (result === "correct") { r.correct++; r.sentences += revealed; } if (result === "skipped") r.skipped++;
    saveLater("stats.json", () => stats);
    return r;
  },
  async getStats() {
    const out = {};
    for (const [id, r] of Object.entries(stats)) out[id] = { plays: r.plays, correct: r.correct };
    return out;
  },
  async getDaily(date, limit) {
    return (daily[date] || []).slice().sort((a, b) => b.score - a.score || a.created_at.localeCompare(b.created_at)).slice(0, limit)
      .map(({ player, name, score, correct, total, grid }) => ({ player, name, score, correct, total, grid }));
  },
  async putDaily(row) {
    const list = daily[row.date] || (daily[row.date] = []);
    const i = list.findIndex(r => r.player === row.player);
    if (i >= 0) { if (row.score > list[i].score) list[i] = row; } else list.push(row);
    const dates = Object.keys(daily).sort();
    while (dates.length > 60) delete daily[dates.shift()];   // keep two months
    writeJson("daily.json", daily, false);
  },
  async rateLimit(key, limit, windowSec) {
    const now = Date.now(), r = rate.get(key);
    if (!r || r.reset < now) { rate.set(key, { n: 1, reset: now + windowSec * 1000 }); return true; }
    return ++r.n <= limit;
  }
};

// Local-only admin extras: backups and one-click website build.
async function extraAdmin(method, p, q) {
  if (p === "/api/admin/backups" && method === "GET") {
    const files = fs.readdirSync(BACKUPS).filter(f => f.endsWith(".json")).sort().reverse();
    return { status: 200, body: files.map(f => ({ file: f, bytes: fs.statSync(path.join(BACKUPS, f)).size })) };
  }
  if (p === "/api/admin/restore" && method === "POST") {
    const file = path.basename(String(q.file || ""));
    const full = path.join(BACKUPS, file);
    if (!/^(movies|settings)_[\dT-]+\.json$/.test(file) || !fs.existsSync(full)) return { status: 404, body: { error: "no such backup" } };
    const data = JSON.parse(fs.readFileSync(full, "utf8"));
    if (file.startsWith("movies_")) await store.putMovies(data); else await store.putSettings(mergeSettings(data));
    return { status: 200, body: { ok: true, restored: file } };
  }
  if (p === "/api/admin/build" && method === "POST") {
    clearTimeout(lazy["wiki_cache.json"]); writeJson("wiki_cache.json", cache, false);
    const res = require("./tools/build.js").build({ quiet: true });
    return { status: 200, body: Object.assign({ ok: true }, res) };
  }
  return null;
}

const api = createApi(store, {
  backend: "local", adminKey: ADMIN_KEY, extraAdmin,
  userAgent: "WikiPlotz/3.0 (personal movie guessing game; local server)"
});

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const PUBLIC = new Set(["/index.html", "/lib/wiki.js", "/lib/poster.js"]);      // everything else (data, tools) stays private

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", c => { data += c; if (data.length > 5e6) { reject(new Error("too large")); req.destroy(); } });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  if (p.startsWith("/api/")) {
    let body = null;
    if (req.method === "POST" || req.method === "PUT") {
      try { const raw = await readBody(req); body = raw ? JSON.parse(raw) : null; }
      catch (e) { res.writeHead(400, { "Content-Type": "application/json" }); return res.end('{"error":"invalid JSON"}'); }
    }
    const ip = req.socket.remoteAddress || "";
    const player = crypto.createHash("sha256").update(ip + "|" + (req.headers["user-agent"] || "")).digest("hex").slice(0, 16);
    const r = await api.handle(req.method, p, Object.fromEntries(url.searchParams), body, { ip, player, auth: req.headers.authorization || "" });
    res.writeHead(r.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(JSON.stringify(r.body));
  }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  const rel = p === "/" ? "/index.html" : p;
  if (!PUBLIC.has(rel)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("not found"); }
  fs.readFile(path.join(ROOT, rel), (err, buf) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(rel)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(buf);
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log("\n  WikiPlotz is running");
    console.log("  Open:   http://localhost:" + PORT);
    console.log("  Admin:  http://localhost:" + PORT + "/?admin");
    console.log("  Data:   " + DATA);
    console.log("  Stop:   Ctrl+C or close this window\n");
  });
}
module.exports = { server, store, api };
