#!/usr/bin/env node
// Check data/movies.json: required fields, duplicates, decade/year, written summaries, and redaction review for cached plots.
"use strict";
const fs = require("fs");
const path = require("path");
const W = require("../lib/wiki.js");
const ROOT = path.join(__dirname, "..");
const movies = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "movies.json"), "utf8"));
let cache = {};
try { cache = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "wiki_cache.json"), "utf8")); } catch (e) {}
const problems = [], warnings = [], ids = new Set(), titles = new Set();
for (const m of movies) {
  const tag = `${m.title} (${m.year})`;
  for (const e of W.validateMovie(m)) problems.push(`${tag}: ${e}`);
  if (ids.has(m.id)) problems.push(`${tag}: duplicate id ${m.id}`);
  if (titles.has(W.norm(m.title))) problems.push(`${tag}: duplicate title`);
  ids.add(m.id); titles.add(W.norm(m.title));
  if (!m.genre) warnings.push(`${tag}: no genre`);
  const R = W.buildRedactor(m, {});
  if (!m.fallback || m.fallback.length < 2) warnings.push(`${tag}: written summary has fewer than 2 sentences`);
  for (const s of m.fallback || []) for (const seg of W.redact(s, R)) if (seg.r) warnings.push(`${tag}: summary gives away "${seg.r}"`);
  const p = cache[m.id];
  if (p && p.source === "wikipedia") {
    const sus = W.suspects(p.sentences, W.buildRedactor(m, p));
    if (sus.length) warnings.push(`${tag}: visible capitalized words in Wikipedia plot: ${sus.join(", ")}`);
  }
}
const fetched = movies.filter(m => cache[m.id] && cache[m.id].source === "wikipedia").length;
console.log(`${movies.length} movies, ${fetched} with cached Wikipedia plots.`);
const by = {}; for (const m of movies) by[m.decade] = (by[m.decade] || 0) + 1;
console.log("By decade: " + Object.entries(by).sort().map(([d, n]) => `${d} ${n}`).join(", "));
if (problems.length) console.log("\nPROBLEMS:\n  " + problems.join("\n  "));
if (warnings.length) console.log("\nWarnings:\n  " + warnings.join("\n  "));
if (!problems.length) console.log("\nNo problems found.");
process.exitCode = problems.length ? 1 : 0;
