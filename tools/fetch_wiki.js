#!/usr/bin/env node
// Fetch every movie's plot from Wikipedia into data/wiki_cache.json (skips ones fetched in the last 60 days).
// Run on a computer with internet access:  node tools/fetch_wiki.js        (add --force to refetch all, or an id to fetch one)
// Then rebuild:  node tools/build.js
"use strict";
const fs = require("fs");
const path = require("path");
const W = require("../lib/wiki.js");
const ROOT = path.join(__dirname, "..");
const CACHE = path.join(ROOT, "data", "wiki_cache.json");
const UA = { "User-Agent": "WikiPlotz/3.0 (personal movie guessing game; bulk fetch)", "Api-User-Agent": "WikiPlotz/3.0" };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const args = process.argv.slice(2), force = args.includes("--force"), only = args.find(a => !a.startsWith("--"));
  const movies = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "movies.json"), "utf8")).filter(m => !only || m.id === only);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch (e) {}
  let ok = 0, fail = 0, skip = 0;
  const failures = [], review = [];
  for (const m of movies) {
    const c = cache[m.id];
    if (!force && c && c.source === "wikipedia" && Date.now() - Date.parse(c.fetchedAt) < 60 * 86400000) { skip++; continue; }
    try {
      const data = await W.fetchMovie(m, fetch, UA);
      cache[m.id] = data; ok++;
      const sus = W.suspects(data.sentences, W.buildRedactor(m, data));
      if (sus.length) review.push(`${m.title}: ${sus.join(", ")}`);
      process.stdout.write(`ok   ${m.title}  ->  ${data.article} (${data.sentences.length} sentences)\n`);
    } catch (e) {
      fail++; failures.push(`${m.title} (${m.year}): ${e.message}`);
      process.stdout.write(`FAIL ${m.title}: ${e.message}\n`);
    }
    fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
    await sleep(250);
  }
  console.log(`\nFetched ${ok}, skipped ${skip} (fresh), failed ${fail}.`);
  if (failures.length) console.log("\nFailed (set a \"wiki\" article title for these in the admin console):\n  " + failures.join("\n  "));
  if (review.length) console.log("\nCapitalized words still visible (add real names to the movie's \"redact\" list, places can stay):\n  " + review.join("\n  "));
  console.log("\nNext: node tools/build.js");
})();
