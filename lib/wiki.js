/* WikiPlotz core: fetch a film's Wikipedia article, pull the opening of its Plot
 * section, find names from the Cast section, and redact them.
 * One file shared by the browser, the local Node server, the Cloudflare Worker
 * and the build tools. No dependencies.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WikiCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const API = "https://en.wikipedia.org/w/api.php";
  const MAX_SENTENCES = 8;

  // Words never redacted from a title ("The", "of", ...), and honorifics kept visible in names.
  const STOP = new Set(("a an the of and or to in on at for from with by as is it its be are was were his her their " +
    "this that these those my your our me you he she we they them i not no part vol volume episode chapter ii iii iv v vi " +
    "movie film who about away there what when where how all out off over into up down get got can will just high").split(" "));
  const HONORIFIC = new Set(("mr mrs ms miss dr doctor jr sr captain capt sergeant sgt lieutenant lt agent detective det officer " +
    "professor prof king queen prince princess uncle aunt general gen colonel col major father mother sister brother judge lord " +
    "lady sir dame chief young old little big baby the of and de da van von le la el al mc saint st president senator coach " +
    "nurse grandpa grandma himself herself narrator voice sheriff deputy mayor inspector commander admiral governor pastor reverend " +
    "count duke duchess emperor empress private corporal ensign marshal warden principal mister madame monsieur aunty").split(" "));

  function norm(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'");
  }

  /* ---------- fetching ---------- */
  function candidates(m) {
    const t = m.title, y = m.year, out = [];
    if (m.wiki) out.push(m.wiki);
    out.push(`${t} (${y} film)`, `${t} (film)`, t);
    return [...new Set(out)];
  }
  function apiUrl(title) {
    const q = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", redirects: "1",
      prop: "extracts|info", inprop: "url", explaintext: "1", exsectionformat: "wiki",
      titles: title, origin: "*"
    });
    return API + "?" + q.toString();
  }

  // fetchImpl: window.fetch / global fetch. headers: e.g. {"User-Agent": "..."} on servers.
  async function fetchMovie(movie, fetchImpl, headers) {
    const f = fetchImpl || fetch;
    let lastErr = "no candidate article found";
    for (const title of candidates(movie)) {
      let data;
      try {
        const r = await f(apiUrl(title), { headers: headers || {} });
        if (!r.ok) { lastErr = "HTTP " + r.status; continue; }
        data = await r.json();
      } catch (e) { lastErr = String(e && e.message || e); continue; }
      const page = data && data.query && data.query.pages && data.query.pages[0];
      if (!page || page.missing || !page.extract) continue;
      const res = extract(page.extract, movie, { article: page.title, url: page.fullurl });
      if (res.ok) return res;
      lastErr = res.reason;
    }
    throw new Error(lastErr);
  }

  /* ---------- parsing ---------- */
  function sections(text) {
    const out = { _intro: "" };
    let cur = "_intro";
    for (const line of String(text).split("\n")) {
      const h = line.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
      if (h) { cur = h[2].trim(); if (!(cur in out)) out[cur] = ""; continue; }
      out[cur] += line + "\n";
    }
    return out;
  }
  function findSection(secs, re) {
    for (const k of Object.keys(secs)) if (re.test(k)) return secs[k];
    return "";
  }

  // "Roy Scheider as Martin Brody, the police chief" -> actor + character
  function parseCast(castText) {
    const actors = [], characters = [];
    for (let line of String(castText).split("\n")) {
      line = line.trim();
      if (!line) continue;
      const m = line.match(/^(.{2,60}?)\s+(?:as|voices|voiced)\s+(.+)$/i);
      if (!m) continue;
      const actor = m[1].replace(/^[-*•\s]+/, "").trim();
      let ch = m[2];
      const nick = [...ch.matchAll(/["“']([^"”']{2,30})["”']/g)].map(x => x[1]);
      ch = ch.split(/,|;|:| – | — | - |\(| who | a | an | the [a-z]/)[0].trim();
      if (/^[A-Z]/.test(actor) && actor.split(" ").length <= 5) actors.push(actor);
      if (ch && /^[A-Z"“]/.test(ch) && ch.split(" ").length <= 6) characters.push(ch.replace(/["“”]/g, ""));
      characters.push(...nick);
    }
    return { actors, characters };
  }

  const TITLE_ABBR = /\b(?:Mr|Mrs|Ms|Dr|St|Lt|Sgt|Capt|Col|Gen|Gov|Sen|Rep|Prof|Rev|Mt|Ft|No|vs|Jr|Sr)\.$/;
  const NEW_SENT = /^(The|A|An|In|On|At|After|When|While|Meanwhile|Later|He|She|They|It|His|Her|Their|Back|There|As|Soon|One|Two|That)\b/;
  function splitSentences(text) {
    const flat = String(text).replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
    const parts = flat.match(/[^.!?]+(?:[.!?]+["'”’)]*|$)\s*/g) || [];
    const out = [];
    let buf = "";
    for (let i = 0; i < parts.length; i++) {
      buf += parts[i];
      const t = buf.trim();
      const next = (parts[i + 1] || "").trimStart();
      const initial = /(?:^|\s)[A-Z]\.$/.test(t) || /\b(?:[A-Za-z]\.){2,}$/.test(t);
      if (next && (TITLE_ABBR.test(t) || (initial && !NEW_SENT.test(next)))) continue;
      if (t) out.push(t);
      buf = "";
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function extract(text, movie, meta) {
    const secs = sections(text);
    const plot = findSection(secs, /^(plot|plot summary|synopsis|story|storyline|premise|summary)$/i);
    if (!plot.trim()) return { ok: false, reason: "no Plot section" };
    const intro = secs._intro || "";
    if (movie.year && !intro.includes(String(movie.year)) && !intro.includes(String(movie.year - 1)) && !intro.includes(String(movie.year + 1)))
      return { ok: false, reason: "article intro does not mention " + movie.year };
    if (!/\bfilm\b|\bmovie\b/i.test(intro)) return { ok: false, reason: "article is not about a film" };
    const cast = parseCast(findSection(secs, /^(cast|voice cast|cast and characters|starring)$/i));
    const sentences = splitSentences(plot).slice(0, MAX_SENTENCES);
    return {
      ok: true, source: "wikipedia",
      article: meta && meta.article || "", url: meta && meta.url || "",
      sentences, characters: cast.characters, actors: cast.actors.slice(0, 6),
      fetchedAt: new Date().toISOString()
    };
  }

  /* ---------- redaction ---------- */
  function nameTokens(list) {
    const out = new Set();
    for (const n of list || []) for (const w of String(n).split(/[\s\-–]+/)) {
      const b = norm(w).replace(/[^a-z0-9'.]/g, "").replace(/\.$/, "").replace(/'s$/, "");
      if (b.length >= 2 && !HONORIFIC.has(b.replace(/\./g, ""))) out.add(b);
    }
    return out;
  }
  function titleTokens(movie) {
    const out = new Set();
    for (const t of [movie.title, ...(movie.altTitles || [])]) for (const w of String(t).split(/[\s:,!?\-–—/]+/)) {
      const b = norm(w).replace(/[^a-z0-9']/g, "").replace(/'s$/, "");
      if (!b || STOP.has(b)) continue;
      if (/^\d+$/.test(b) || b.length >= 3) out.add(b);
      if (b.length > 4 && b.endsWith("s") && !b.endsWith("ss")) out.add(b.slice(0, -1));
    }
    return out;
  }
  function buildRedactor(movie, plotData) {
    const pd = plotData || {};
    return {
      title: titleTokens(movie),
      names: nameTokens([...(pd.characters || []), ...(pd.actors || []), movie.director || ""]),
      extra: nameTokens(movie.redact || []),
      keep: new Set((movie.keep || []).map(k => norm(k)))
    };
  }
  const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}'’.\-]*[\p{L}\p{N}])?/gu;

  // Returns [{t:"text"}, {r:"hidden text", s:"'s"}...] for rendering.
  function redact(sentence, R) {
    const segs = [];
    let last = 0, m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(sentence))) {
      const word = m[0];
      const poss = word.match(/['’]s$/i);
      const base = poss ? word.slice(0, -2) : word;
      const n = norm(base);
      const cap = /^\p{Lu}/u.test(base);
      const hit = !R.keep.has(n) && (R.title.has(n) || R.extra.has(n) || (cap && R.names.has(n)) ||
        (cap && n.includes("-") && n.split("-").some(p => R.names.has(p) || R.title.has(p))));
      if (!hit) continue;
      const gap = sentence.slice(last, m.index);
      const prev = segs[segs.length - 1];
      if (prev && prev.r !== undefined && !prev.s && /^\s*$/.test(gap)) prev.r += gap + base;
      else { if (gap) segs.push({ t: gap }); segs.push({ r: base }); }
      if (poss) segs[segs.length - 1].s = poss[0];
      last = m.index + word.length;
    }
    if (last < sentence.length) segs.push({ t: sentence.slice(last) });
    return segs;
  }

  // Capitalized mid-sentence words left visible: likely names the admin should add to "redact".
  function suspects(sentences, R) {
    const found = new Map();
    for (const s of sentences) {
      let m, i = 0;
      WORD.lastIndex = 0;
      while ((m = WORD.exec(s))) {
        const w = m[0].replace(/['’]s$/i, "");
        const before = s.slice(0, m.index).trim();
        const start = i === 0 || /[.!?:"“]$/.test(before);
        i++;
        if (start || !/^\p{Lu}\p{Ll}/u.test(w)) continue;
        const n = norm(w);
        if (R.title.has(n) || R.names.has(n) || R.extra.has(n) || R.keep.has(n) || COMMON_CAPS.has(n) || HONORIFIC.has(n.replace(/\./g, ""))) continue;
        found.set(w, (found.get(w) || 0) + 1);
      }
    }
    return [...found.keys()];
  }
  const COMMON_CAPS = new Set(("january february march april may june july august september october november december monday tuesday " +
    "wednesday thursday friday saturday sunday christmas easter thanksgiving halloween god earth america american americans british " +
    "english french german germans soviet russian russians chinese japanese mexican italian irish jewish catholic christian nazi nazis " +
    "army navy air force marines marine police fbi cia nasa new york city los angeles london paris washington chicago california texas " +
    "england france germany china japan russia mexico africa europe vietnam world war ii i states united north south east west").split(" "));

  // Plot data for a movie when Wikipedia is unavailable: the written summary.
  function fallbackData(movie) {
    return { ok: true, source: "summary", article: "", url: "", sentences: movie.fallback || [], characters: [], actors: [], fetchedAt: "" };
  }

  // Basic record checks used by the admin console, server and lint tool.
  function validateMovie(m) {
    const errs = [];
    if (!m || typeof m !== "object") return ["not an object"];
    if (!m.id || !/^[a-z0-9-]+$/.test(m.id)) errs.push("id must be lowercase letters, digits and dashes");
    if (!m.title || typeof m.title !== "string") errs.push("title is required");
    if (!Number.isInteger(m.year) || m.year < 1900 || m.year > 2100) errs.push("year must be a 4-digit year");
    if (m.decade && m.year && m.decade !== `${Math.floor(m.year / 10) * 10}s`) errs.push("decade does not match year");
    for (const k of ["altTitles", "redact", "keep", "fallback"]) if (m[k] !== undefined && !Array.isArray(m[k])) errs.push(k + " must be a list");
    if (!m.director) errs.push("director is required");
    return errs;
  }

  return { candidates, apiUrl, fetchMovie, sections, parseCast, splitSentences, extract,
    buildRedactor, redact, suspects, fallbackData, validateMovie, norm, MAX_SENTENCES };
});
