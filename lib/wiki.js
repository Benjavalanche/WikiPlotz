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
  // title: one article name, or several joined with "|". Asks for the article source rather than
  // Wikipedia's plain-text extract, because the extract drops the cast lists many articles use.
  function apiUrl(title) {
    const q = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", redirects: "1",
      prop: "info|revisions", inprop: "url", rvprop: "content", rvslots: "main",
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
        if (r.status === 429) { lastErr = "Wikipedia is limiting requests, try again in a minute"; break; }
        if (!r.ok) { lastErr = "HTTP " + r.status; continue; }
        data = await r.json();
      } catch (e) { lastErr = String(e && e.message || e); continue; }
      const page = data && data.query && data.query.pages && data.query.pages[0];
      const res = pageResult(page, movie);
      if (!res) continue;
      if (res.ok) return res;
      lastErr = res.reason;
    }
    throw new Error(lastErr);
  }

  // One page of an API answer -> plot data, { ok: false, reason }, or null when there is no such article.
  function pageResult(page, movie) {
    if (!page || page.missing) return null;
    const rev = page.revisions && page.revisions[0], src = rev && rev.slots && rev.slots.main && rev.slots.main.content;
    if (!src && !page.extract) return null;
    const meta = { article: page.title, url: page.fullurl };
    return extract(src ? plainText(needed(src)) : page.extract, movie, src ? Object.assign(meta, { starring: starring(src) }) : meta);
  }

  /* ---------- article source -> plain text ---------- */
  const ENTITIES = { nbsp: " ", thinsp: " ", ndash: "–", mdash: "—", amp: "&", quot: '"', lt: "<", gt: ">", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", eacute: "é" };
  // Templates whose contents are text we want. Every other template (infobox, citations, notes) is dropped.
  const KEEP_ALL = /^(cast ?list(ing)?|castlist|cast list break|plain ?list|flat ?list|unbulleted list|ubl|hlist|columns-list|col-list|div col|bulleted list|small|nowrap|nobr|center|abbr|ill|interlanguage link|nihongo|character|visible anchor|anchor text|em|strong|not a typo|sic|as written|proper name)$/i;
  function template(body) {
    const parts = body.split("|"), name = parts[0].trim().toLowerCase().replace(/_/g, " ");
    const args = parts.slice(1).filter(a => !/^\s*[\w -]{1,20}=/.test(a)).map(a => a.replace(/^\s*1=/, ""));
    if (name === "sortname") return (args[0] || "").trim() + " " + (args[1] || "").trim();
    if (/^(lang|langx?-?\w*|transl?|transliteration)$/.test(name)) return (args[args.length > 1 ? 1 : 0] || "").trim();
    if (/^(nbsp|space|spaces|thinsp)$/.test(name)) return " ";
    if (/^(ndash|snd|spnd|spaced ndash|spaced en dash)$/.test(name)) return " – ";
    if (/^(mdash|em dash|spaced em dash)$/.test(name)) return "—";
    if (/^('|apostrophe|')$/.test(name)) return "'";
    if (name === "'s") return "'s";
    if (/^(convert|cvt)$/.test(name)) return `${(args[0] || "").trim()} ${{ mi: "miles", ft: "feet", km: "km", lb: "pounds", mph: "mph", in: "inches", acre: "acres", yd: "yards" }[(args[1] || "").trim()] || (args[1] || "").trim()}`;
    if (/^(us\$|usd|\$|gbp|£|currency)$/.test(name)) return (name === "£" || name === "gbp" ? "£" : "$") + (args[0] || "").trim();
    if (/^(nihongo|ill|interlanguage link|abbr|sic|as written|proper name|not a typo)$/.test(name)) return (args[0] || "").trim();
    if (KEEP_ALL.test(name)) return args.join("\n");
    // Older cast lists put the names in as numbered or bare lines: keep any template that reads like one.
    const listed = args.filter(a => /^\s*\*/m.test(a) && /\bas\b/.test(a));
    return listed.length ? "\n" + listed.join("\n") + "\n" : "";
  }
  function plainText(src) {
    let t = String(src).replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<ref\b[^>]*\/>/gi, "").replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "")
      .replace(/<(gallery|timeline|math|score)\b[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n");
    for (let i = 0, was = ""; i < 8 && was !== t; i++) {                // links, innermost first
      was = t;
      t = t.replace(/\[\[([^\[\]]*)\]\]/g, (_, b) => {
        if (/^\s*:?(file|image|category)\s*:/i.test(b)) return "";
        const p = b.split("|"); return (p.length > 1 ? p[p.length - 1] : p[0].replace(/#.*$/, "")).trim() || "";
      });
    }
    for (let i = 0, was = ""; i < 12 && was !== t; i++) { was = t; t = t.replace(/\{\{([^{}]*)\}\}/g, (_, b) => template(b)); }
    // Tables: "| actor || role" or one cell per line, a row at a time -> "actor as role"
    t = t.replace(/^\s*\{\|[\s\S]*?^\s*\|\}/gm, tb => tb.split(/^\s*\|-.*$/m).slice(1).map(row => {
      const cells = row.split(/\n\s*[|!]|\|\||!!/).slice(1).map(c => c.replace(/^[^|\[\]]*=[^|]*\|/, "").replace(/\|\}?\s*$/, "").trim()).filter(Boolean);
      return cells.length > 1 && !/^(actor|name|performer|cast|character|role)s?$/i.test(cells[0]) ? cells[0] + " as " + cells[1] : "";
    }).filter(Boolean).join("\n"));
    return t.replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1").replace(/'{2,}/g, "").replace(/<\/?[a-z][^>]*>/gi, "")
      .replace(/__[A-Z]+__/g, "").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, e) => ENTITIES[e] || m)
      .replace(/[\u00a0\u2009\u202f]/g, " ").replace(/^[ \t]*[*:;#]+[ \t]*/gm, "").replace(/[ \t]{2,}/g, " ");
  }
  // Only the introduction, plot and cast get parsed. That's a small part of a long article, and a free
  // Cloudflare Worker has 10 ms of processing time per request (a first read takes about 6).
  function needed(src) {
    const want = /^(plot|synopsis|story|storyline|premise|summary)\b|\b(cast|casting|characters|starring)\b/i;
    let keep = 1, out = "";                                            // heading level being kept: 1 is the introduction, 0 is none
    for (const part of String(src).split(/^(?===+[^=\n].*==[ \t]*$)/m)) {
      const h = part.match(/^(=+)[ \t]*(.*?)[ \t]*=+[ \t]*$/m), level = h && part.startsWith("=") ? h[1].length : 1;
      if (level > 1 && !(keep > 1 && level > keep)) keep = want.test(h[2]) ? level : 0;
      if (keep) out += part;
    }
    return out;
  }
  // The infobox "starring" list, for articles whose Cast section is prose.
  function starring(src) {
    const m = String(src).match(/^\s*\|\s*starring\s*=([\s\S]*?)(?=^\s*\|\s*[\w ]+=|^\}\})/m);
    if (!m) return [];
    const open = (m[1].match(/\{\{/g) || []).length - (m[1].match(/\}\}/g) || []).length;       // list cut off before its closing braces
    return plainText(m[1] + "}}".repeat(Math.max(0, open))).split("\n").map(s => s.replace(/\s*\(.*$/, "").trim())
      .filter(s => /^\p{Lu}/u.test(s) && s.length < 40 && !/[={}|]/.test(s));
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
  // Everything under Cast, including its subsections ("Main cast", "Voice cast", ...).
  function castText(secs) {
    let on = false, out = "";
    for (const k of Object.keys(secs)) {
      if (/^(voice )?(cast|casting|characters|starring)\b|\b(cast|characters)$/i.test(k)) on = true;
      else if (on && !/^(main|principal|supporting|additional|other|minor|cameos?|uncredited|humans?|animals?|voices?|live.action|puppet|performers?|notable)\b/i.test(k)) on = false;
      if (on) out += secs[k] + "\n";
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
    const cast = parseCast(castText(secs));
    const star = meta && meta.starring || [];
    const actors = star.length ? [...star, ...cast.actors.filter(a => !star.includes(a))] : cast.actors;
    const sentences = splitSentences(plot).slice(0, MAX_SENTENCES);
    return {
      ok: true, source: "wikipedia",
      article: meta && meta.article || "", url: meta && meta.url || "",
      sentences, characters: cast.characters, actors: actors.slice(0, 6),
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
      const family = cap && n.length > 4 && (/[^s]s$/.test(n) && n.slice(0, -1) || /(s|x|z|ch|sh)es$/.test(n) && n.slice(0, -2));   // "the Harveys"
      const hit = !R.keep.has(n) && (R.title.has(n) || R.extra.has(n) || (cap && R.names.has(n)) || (family && R.names.has(family)) ||
        (cap && n.includes("-") && n.split("-").some(p => R.names.has(p) || R.title.has(p) || R.extra.has(p))));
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
    const found = new Map(), hidden = w => { const g = redact(w, R); return g.length > 0 && g[0].r !== undefined; };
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
        const at = WORD.lastIndex, seen = hidden(w); WORD.lastIndex = at;              // redact() shares this regex
        if (seen || R.keep.has(n) || COMMON_CAPS.has(n) || HONORIFIC.has(n.replace(/\./g, ""))) continue;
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

  return { candidates, apiUrl, fetchMovie, pageResult, plainText, sections, parseCast, splitSentences, extract,
    buildRedactor, redact, suspects, fallbackData, validateMovie, norm, MAX_SENTENCES };
});
