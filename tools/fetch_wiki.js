#!/usr/bin/env node
// Fetch every movie's plot from Wikipedia into data/wiki_cache.json (skips ones fetched in the last 60 days).
// Articles are requested in batches, so the whole list takes about a minute, and the tool waits when Wikipedia asks it to.
// Run on a computer with internet access:  node tools/fetch_wiki.js        (add --force to refetch all, or an id to fetch one)
// Then rebuild:  node tools/build.js
"use strict";
const fs = require("fs");
const path = require("path");
const W = require("../lib/wiki.js");
require("../lib/certs.js");
const ROOT = path.join(__dirname, "..");
const CACHE = path.join(ROOT, "data", "wiki_cache.json");
const UA = { "User-Agent": "WikiPlotz/3.0 (personal movie guessing game; bulk fetch)", "Api-User-Agent": "WikiPlotz/3.0" };
const BATCH = 15;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// One request, repeated after a pause if Wikipedia says to slow down.
async function get(titles) {
  for (let i = 0; ; i++) {
    const r = await fetch(W.apiUrl(titles.join("|")), { headers: UA });
    if (r.ok) return (await r.json()).query || {};
    if ((r.status !== 429 && r.status !== 503) || i >= 5) throw new Error("HTTP " + r.status);
    const wait = Math.min(120, parseInt(r.headers.get("retry-after"), 10) || 5 * 2 ** i);
    console.log(`     Wikipedia asked for a pause, waiting ${wait}s`);
    await sleep(wait * 1000);
  }
}
// Article names asked for -> pages, following the API's own renames and redirects.
async function pages(titles) {
  const q = await get(titles), next = new Map(), byTitle = new Map((q.pages || []).map(p => [p.title, p]));
  for (const x of [...(q.normalized || []), ...(q.redirects || [])]) next.set(x.from, x.to);
  return titles.map(t => { for (let i = 0; i < 4 && next.has(t); i++) t = next.get(t); return byTitle.get(t); });
}

(async () => {
  const args = process.argv.slice(2), force = args.includes("--force"), only = args.find(a => !a.startsWith("--"));
  const movies = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "movies.json"), "utf8")).filter(m => !only || m.id === only);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch (e) {}
  const fresh = c => c && c.source === "wikipedia" && Date.now() - Date.parse(c.fetchedAt) < 60 * 86400000;
  let todo = movies.filter(m => force || !fresh(cache[m.id])).map(m => ({ m, names: W.candidates(m), why: "no matching article found" }));
  const skip = movies.length - todo.length, failures = [], review = [];
  let ok = 0;

  // Round 1 tries each film's likeliest article name, round 2 the next name for those still missing, and so on.
  while (todo.length) {
    const again = [];
    for (let i = 0; i < todo.length; i += BATCH) {
      const part = todo.slice(i, i + BATCH);
      let got = [];
      try { got = await pages(part.map(x => x.names[0])); } catch (e) { part.forEach(x => x.why = e.message); }
      part.forEach((x, j) => {
        const page = got[j], cut = page && !page.missing && !page.revisions;     // left out of a large answer: ask again
        const res = cut ? null : W.pageResult(page, x.m);
        if (res && res.ok) {
          cache[x.m.id] = res; ok++;
          const sus = W.suspects(res.sentences, W.buildRedactor(x.m, res));
          if (sus.length) review.push(`${x.m.title}: ${sus.join(", ")}`);
          console.log(`ok   ${x.m.title}  ->  ${res.article} (${res.sentences.length} sentences)`);
          return;
        }
        if (res) x.why = res.reason;
        if (!cut || (x.cuts = (x.cuts || 0) + 1) > 3) x.names.shift();
        if (x.names.length) again.push(x); else failures.push(`${x.m.title} (${x.m.year}): ${x.why}`);
      });
      fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
      await sleep(400);
    }
    todo = again;
  }
  console.log(`\nFetched ${ok}, skipped ${skip} (fresh), failed ${failures.length}.`);
  if (failures.length) console.log("\nFailed (set a \"wiki\" article title for these in the admin console):\n  " + failures.join("\n  "));
  if (review.length) console.log("\nCapitalized words still visible (add real names to the movie's \"redact\" list, places can stay):\n  " + review.join("\n  "));
  console.log("\nNext: node tools/build.js");
})();
