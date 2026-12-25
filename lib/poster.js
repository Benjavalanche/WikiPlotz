/* WikiPlotz posters: draws an original minimalist poster for any film, as an SVG string.
 * Nothing here is a copy of a real poster. The genre picks the colors and the picture, and the
 * film's id seeds the variation, so a film always gets the same poster.
 *
 * WikiPoster.svg(movie, { genre, year, director, title, wipe })
 *   Each flag says whether that fact is known yet. Unknown facts are drawn as black bars, and no
 *   hidden text is put in the markup. With no genre the poster is the plain yellow "mystery" sheet.
 *   wipe: draw the title with bars that slide away (used once, when the film is revealed).
 * One file shared by the game, the website build and the tests. No dependencies.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WikiPoster = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const INK = "#1b1620", PAPER = "#f6efe2", MARK = "#ffd93b";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function seedOf(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
  function rng(seed) {
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  /* ---------- drawing helpers ---------- */
  const n = v => Math.round(v * 10) / 10;
  const C = (x, y, r, f, x2) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}" ${x2 || ""}/>`;
  const R = (x, y, w, h, f, x2) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}" ${x2 || ""}/>`;
  const P = (d, f, x2) => `<path d="${d}" fill="${f}" ${x2 || ""}/>`;
  const poly = (pts, f, x2) => `<polygon points="${pts.map(p => n(p[0]) + "," + n(p[1])).join(" ")}" fill="${f}" ${x2 || ""}/>`;
  const line = (d, c, w, x2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${x2 || ""}/>`;
  const stars = (r, k, c, maxY) => Array.from({ length: k }, () => C(8 + r() * 184, 8 + r() * maxY, .8 + r() * 1.5, c)).join("");

  /* ---------- pictures: each fills a 200 x 200 square ----------
   * p = { bg, a, b, c } colors, r = seeded random */
  const PICS = {
    planet(p, r) {
      const x = 78 + r() * 44, y = 98 + r() * 16, q = 40 + r() * 20, w = q * 1.75, h = q * .42, tilt = -28 + r() * 16;
      return stars(r, 26, PAPER, 180) + `<g transform="rotate(${n(tilt)} ${n(x)} ${n(y)})">` +
        line(`M${n(x - w)} ${n(y)}A${n(w)} ${n(h)} 0 0 1 ${n(x + w)} ${n(y)}`, p.b, 7) + C(x, y, q, p.a) +
        line(`M${n(x - w)} ${n(y)}A${n(w)} ${n(h)} 0 0 0 ${n(x + w)} ${n(y)}`, p.b, 7) + "</g>" + C(30 + r() * 20, 34 + r() * 14, 8, p.c);
    },
    portal(p, r) {
      let o = ""; const dx = -5 + r() * 10, cols = [p.a, p.bg, p.b, p.bg, p.c, p.bg, p.a, p.bg];
      cols.forEach((c, i) => o += `<ellipse cx="${n(100 + dx * i)}" cy="${n(96 + i * 7)}" rx="${n(94 - i * 11.5)}" ry="${n(90 - i * 11.5)}" fill="${c}"/>`);
      return o + R(100 + dx * 7 - 1.5, 134, 3, 14, PAPER) + C(100 + dx * 7, 131, 2.6, PAPER);
    },
    orbit(p, r) {
      const x = 100, y = 100; let o = stars(r, 14, PAPER, 180);
      [34, 56, 80].forEach((q, i) => { const t = r() * 6.28; o += C(x, y, q, "none", `stroke="${p.c}" stroke-width="1.6"`) + C(x + q * Math.cos(t), y + q * Math.sin(t), 6 + i * 3.4, i === 1 ? p.b : PAPER); });
      return o + C(x, y, 19, p.a);
    },
    spiral(p, r) {
      let o = ""; const turn = 7 + r() * 5;
      for (let i = 0; i < 12; i++) { const s = 236 * Math.pow(.79, i); o += R(100 - s / 2, 100 - s / 2, s, s, i % 2 ? p.bg : p.a, `transform="rotate(${n(i * turn)} 100 100)"`); }
      return o + C(100, 100, 6, p.b);
    },
    keyhole(p, r) {
      const y = 78 + r() * 10;
      return C(100, y, 46, p.a) + poly([[84, y + 28], [116, y + 28], [136, 200], [64, 200]], p.a) + `<ellipse cx="100" cy="${n(y)}" rx="27" ry="15" fill="${PAPER}"/>` + C(100 + (r() * 16 - 8), y, 11, p.b) + C(100, y, 4, INK);
    },
    stairs(p, r) {
      let o = ""; const k = 6 + Math.floor(r() * 3), w = 200 / k;
      for (let i = 0; i < k; i++) o += R(i * w, 196 - (i + 1) * (150 / k), w + .5, 200, i % 2 ? p.a : p.b);
      const at = 1 + Math.floor(r() * 3), fy = 196 - (at + 1) * (150 / k);
      return C(44, 44, 20, p.c) + o + R((at + .5) * w - 3, fy - 17, 6, 17, INK) + C((at + .5) * w, fy - 21, 4.4, INK);
    },
    bounce(p, r) {
      const f = 176, a = 66 + r() * 14; let o = "";
      const arc = (x1, x2, h) => { for (let t = 0; t <= 1.001; t += .125) o += C(x1 + (x2 - x1) * t, f - 14 - h * 4 * t * (1 - t), 3, p.c); };
      arc(-20, 46, 128); arc(46, 100, 92);
      return R(0, f, 200, 24, p.b) + o + C(100 + a * .55, f - a * .72, a * .72, p.a) + C(100 + a * .75, f - a * .95, a * .13, p.b);
    },
    tiles(p, r) {
      let o = ""; const cols = [p.a, p.b, p.c], s = 50;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const c = cols[Math.floor(r() * 3)], q = Math.floor(r() * 5), X = x * s, Y = y * s;
        if (q === 4) o += C(X + s / 2, Y + s / 2, s * .36, c);
        else { const cx = X + (q % 2) * s, cy = Y + (q > 1 ? s : 0), dx = q % 2 ? -s : s, dy = q > 1 ? -s : s;
          o += P(`M${cx} ${cy}L${cx + dx} ${cy}A${s} ${s} 0 0 ${dx * dy > 0 ? 1 : 0} ${cx} ${cy + dy}Z`, c); }
      }
      return o;
    },
    grin(p, r) {
      const e = 13 + r() * 8, f = 13 + r() * 8;
      return C(66, 56, e, p.c) + C(134, 56, f, p.c) + C(66 + e * .3, 56, e * .36, PAPER) + C(134 + f * .3, 56, f * .36, PAPER) +
        P("M22 92H178A78 78 0 0 1 22 92Z", p.a) + P("M34 92H166V104A8 8 0 0 1 158 112H42A8 8 0 0 1 34 104Z", p.b) + (r() > .5 ? R(94, 92, 12, 20, p.a) : "");
    },
    window(p, r) {
      const x = 34 + r() * 14; let o = poly([[x + 46, 200], [x + 128, 200], [x + 92, 136], [x + 38, 136]], p.b, 'opacity=".85"');
      o += R(0, 134, 200, 3, p.a) + R(x, 24, 62, 88, p.b);
      return o + R(x + 29, 24, 4, 88, p.bg) + R(x, 64, 62, 4, p.bg) + C(x + 100, 150, 5.5, p.a) + R(x + 96, 156, 8, 26, p.a);
    },
    alone(p, r) {
      const x = 60 + r() * 80;
      return C(100, 104, 82, p.a) + R(0, 172, 200, 28, p.b) + R(x - 3.5, 148, 7, 24, INK) + C(x, 143, 5, INK) + poly([[x - 3.5, 172], [x + 3.5, 172], [x + 34, 200], [x + 22, 200]], INK, 'opacity=".3"');
    },
    lanes(p, r) {
      let o = ""; for (let i = 0; i < 5; i++) o += line(`M${n(-20 + i * 26)} 206C${n(30 + i * 26)} 130 ${n(70 + i * 20)} 90 ${n(230)} ${n(20 + i * 30)}`, p.a, 3.4);
      return o + C(62 + r() * 20, 58 + r() * 14, 34, p.b) + line(`M${36} ${60}q30 -18 62 4`, p.bg, 3);
    },
    field(p, r) {
      const s = `stroke="${p.a}" stroke-width="4"`;
      return R(16, 16, 168, 200, "none", s) + line("M16 104H184", p.a, 4) + C(100, 104, 36, "none", s) + R(62, 16, 76, 34, "none", s) + C(60 + r() * 80, 74 + r() * 80, 13, p.b);
    },
    staff(p, r) {
      let o = ""; const y = i => 62 + i * 20;
      for (let i = 0; i < 5; i++) o += line(`M-4 ${y(i)}C50 ${y(i) - 34} 120 ${y(i) + 34} 204 ${y(i) - 10}`, p.b, 3);
      for (let i = 0; i < 4; i++) { const x = 34 + i * 42, q = 66 + r() * 66; o += R(x + 8, q - 42, 3.4, 42, p.a) + `<ellipse cx="${n(x)}" cy="${n(q)}" rx="12" ry="9" fill="${p.a}" transform="rotate(-20 ${n(x)} ${n(q)})"/>`; }
      return o;
    },
    spotlight(p, r) {
      const x = 80 + r() * 40;
      return poly([[x - 10, 0], [x + 10, 0], [x + 66, 170], [x - 66, 170]], p.b, 'opacity=".9"') + `<ellipse cx="${n(x)}" cy="170" rx="66" ry="16" fill="${p.a}"/>` + R(x - 5, 124, 10, 44, INK) + C(x, 116, 8, INK) + line(`M${n(x)} 132l22 -18M${n(x)} 132l-20 14`, INK, 5);
    },
    door(p, r) {
      const x = 62 + r() * 24;
      return R(x, 30, 72, 142, p.a) + poly([[x, 30], [x + 44, 44], [x + 44, 190], [x, 172]], p.bg) + poly([[x + 44, 172], [x + 72, 172], [x + 118, 200], [x + 44, 200]], p.a, 'opacity=".55"') + C(x + 37, 116, 3.4, p.b);
    },
    teeth(p, r) {
      const k = 7, w = 200 / k; let o = C(100, 100, 70, p.a);
      for (let i = 0; i < k; i++) { const d = 44 + r() * 34, u = 34 + r() * 34; o += poly([[i * w, 0], [(i + 1) * w, 0], [(i + .5) * w, d]], p.b) + poly([[i * w, 200], [(i + 1) * w, 200], [(i + .5) * w, 200 - u]], p.b); }
      return o;
    },
    burst(p, r) {
      let o = ""; const k = 14, t0 = r() * .4;
      for (let i = 0; i < k; i++) { const t = t0 + i * 6.2832 / k, u = t + 3.1416 / k; o += poly([[100, 104], [100 + 190 * Math.cos(t), 104 + 190 * Math.sin(t)], [100 + 190 * Math.cos(u), 104 + 190 * Math.sin(u)]], p.a); }
      return o + C(100, 104, 48, p.b) + (r() > .5 ? poly([[108, 68], [78, 110], [98, 110], [90, 142], [124, 98], [103, 98]], p.c)
        : poly(Array.from({ length: 10 }, (_, i) => { const t = -1.5708 + i * .62832, q = i % 2 ? 14 : 35; return [100 + q * Math.cos(t), 104 + q * Math.sin(t)]; }), p.c));
    },
    beams(p, r) {
      let o = C(150, 44, 19, p.b); const g = 160;
      [[20, -30], [78, 40], [150, -52], [186, -10]].forEach(([x, d]) => { const e = x + d + r() * 40; o += poly([[x - 3, g + 10], [x + 3, g + 10], [e + 24, 0], [e - 12, 0]], p.a, 'opacity=".5"'); });
      o += P(`M0 ${g}Q50 ${g - 22} 100 ${g - 4}T200 ${g - 10}V200H0Z`, p.c);
      for (let i = 0; i < 6; i++) o += R(14 + i * 32, g - 6 + (i % 2) * 5, 3, 22, p.bg);
      return o + line(`M0 ${g + 4}H200M0 ${g + 12}H200`, p.bg, 1);
    },
    house(p, r) {
      const x = 78 + r() * 40, s = 20 + r() * 8;
      return C(40 + r() * 20, 46, s, p.b) + C(100, 292, 152, p.c) + R(x - 26, 108, 52, 42, p.a) + poly([[x - 36, 110], [x, 76], [x + 36, 110]], INK) + R(x + 14, 78, 9, 22, INK) + R(x - 14, 120, 13, 13, MARK) + R(x + 5, 120, 11, 30, INK);
    },
    peaks(p, r) {
      const t = 40 + r() * 24, u = 110 + r() * 40;
      let o = C(148, 56, 24, p.c) + poly([[-20, 200], [70, t], [170, 200]], p.a) + poly([[70, t], [92, t + 36], [74, t + 30], [58, t + 42], [50, t + 32]], PAPER) + poly([[60, 200], [u, 92], [230, 200]], p.b);
      for (let i = 0; i < 9; i++) o += C(18 + i * 15, 188 - Math.sin(i * .7) * 9 - i * 5, 2.3, PAPER);
      return o;
    },
    compass(p, r) {
      let o = C(100, 100, 82, p.b) + C(100, 100, 70, "none", `stroke="${p.bg}" stroke-width="2.4" stroke-dasharray="2.5 6.7"`); const t0 = r() * 40 - 20;
      o += `<g transform="rotate(${n(t0)} 100 100)">`; for (let i = 0; i < 4; i++) o += `<g transform="rotate(${i * 90} 100 100)">` + poly([[100, 34], [112, 88], [100, 100]], p.a) + poly([[100, 34], [88, 88], [100, 100]], i ? PAPER : p.c) + "</g>";
      return o + "</g>" + C(100, 100, 6, INK);
    },
    pair(p, r) {
      const t = (r() * 70 - 35) * Math.PI / 180, d = 34, q = 58, y = 102, ax = 100 - d * Math.cos(t), ay = y - d * Math.sin(t), bx = 100 + d * Math.cos(t), by = y + d * Math.sin(t);
      const h = Math.sqrt(q * q - d * d), ux = -Math.sin(t) * h, uy = Math.cos(t) * h;
      return C(ax, ay, q, p.a) + C(bx, by, q, p.b) + P(`M${n(100 + ux)} ${n(y + uy)}A${q} ${q} 0 0 1 ${n(100 - ux)} ${n(y - uy)}A${q} ${q} 0 0 1 ${n(100 + ux)} ${n(y + uy)}Z`, p.c);
    },
    stroll(p, r) {
      const x = 92 + r() * 16;
      return C(100, 78, 56, p.a) + R(0, 150, 200, 50, p.b) + P(`M${n(x - 46)} 104A46 46 0 0 1 ${n(x + 46)} 104Z`, p.c) + R(x - 1.4, 100, 2.8, 46, INK) + C(x - 11, 122, 6, INK) + C(x + 11, 122, 6, INK) + R(x - 16, 129, 10, 32, INK, 'rx="4"') + poly([[x + 11, 126], [x + 21, 162], [x + 3, 162]], INK);
    },
    blast(p, r) {
      const spikes = (q, k, f) => poly(Array.from({ length: k * 2 }, (_, i) => { const t = i * Math.PI / k, w = i % 2 ? q * .56 : q * (.85 + r() * .4); return [100 + w * Math.cos(t), 100 + w * Math.sin(t)]; }), f);
      return spikes(104, 12, p.a) + spikes(66, 11, p.b) + spikes(32, 9, p.c);
    },
    slashes(p, r) {
      let o = ""; let x = -70; const cols = [p.a, p.b, p.c, p.a, p.b];
      for (let i = 0; i < 5; i++) { const w = 12 + r() * 32; o += poly([[x, 200], [x + w, 200], [x + w + 110, 0], [x + 110, 0]], cols[i]); x += w + 12 + r() * 18; }
      return o + C(144, 128, 25, PAPER) + C(144, 128, 15, INK);
    },
    blinds(p, r) {
      let o = C(100, 100, 74, p.a) + C(112 + r() * 14, 92, 26, p.b);
      for (let i = 0; i < 10; i++) o += R(0, 6 + i * 20, 200, 9, p.bg);
      return o + R(150 + r() * 16, 0, 2.4, 200, p.c);
    },
    lineup(p, r) {
      let o = ""; for (let i = 0; i < 8; i++) o += R(0, 18 + i * 22, 200, 2, p.a, 'opacity=".55"');
      for (let i = 0; i < 4; i++) { const h = 88 + r() * 58, x = 28 + i * 48; o += C(x, 200 - h, 12, i === 2 ? p.b : p.c) + P(`M${x - 19} 200V${n(236 - h)}A19 19 0 0 1 ${x + 19} ${n(236 - h)}V200Z`, i === 2 ? p.b : p.c); }
      return o;
    },
    castle(p, r) {
      let o = stars(r, 20, PAPER, 100) + C(62 + r() * 76, 62, 36, p.a) + poly([[-10, 200], [60, 118], [140, 200]], p.b) + poly([[80, 200], [150, 126], [220, 200]], p.b);
      [[70, 104, 15], [92, 78, 18], [116, 96, 14], [134, 122, 12]].forEach(([x, y, w]) => { const j = r() * 10; o += R(x, y + j, w, 130, p.c) + poly([[x - 3, y + j], [x + w / 2, y + j - 26], [x + w + 3, y + j]], p.c) + R(x + w / 2 - 1.6, y + j + 12, 3.2, 7, p.a); });
      return o;
    },
    crescent(p, r) {
      const k = r() * 14;
      return stars(r, 24, PAPER, 150) + C(100, 84, 54, p.a) + C(122 + k, 74, 47, p.bg) + P("M0 158Q40 132 84 156T200 146V200H0Z", p.b) + P("M0 178Q60 156 120 178T200 172V200H0Z", p.c);
    },
    frames(p, r) {
      let o = R(0, 168, 200, 32, p.c); const k = 6;
      for (let i = 0; i < k; i++) { const t = i / (k - 1), sq = i > 3; const x = 26 + t * 146, y = 140 - Math.sin(t * Math.PI) * 96, q = 22 + (sq ? 4 : 0);
        o += `<g opacity="${n(.25 + .75 * t)}">` + R(x - q, y - q, q * 2, q * 2, i % 2 ? p.b : p.a, `rx="${n(q * (1 - t))}" transform="rotate(${n(t * 90 + r() * 10)} ${n(x)} ${n(y)})"`) + "</g>"; }
      return o;
    },
    blocks(p, r) {
      const o = [f => R(68, 128, 64, 64, f), f => C(100, 92, 34, f), f => poly([[100, 6], [136, 62], [64, 62]], f)], cols = r() > .5 ? [p.a, p.b, p.c] : [p.b, p.c, p.a];
      return o.map((g, i) => g(cols[i])).join("") + C(90, 90, 4.4, INK) + C(110, 90, 4.4, INK) + line("M88 102q12 10 24 0", INK, 3) + C(28 + r() * 14, 60 + r() * 60, 13, p.a) + R(158, 70 + r() * 60, 23, 23, p.b, `transform="rotate(${n(r() * 60)} 168 100)"`);
    },
    mesa(p, r) {
      const x = 60 + r() * 80;
      return C(x, 104, 62, p.b) + poly([[0, 158], [18, 158], [30, 92], [84, 92], [96, 158], [200, 158], [200, 200], [0, 200]], p.a) + poly([[122, 158], [132, 112], [168, 112], [178, 158]], p.c) + R(0, 158, 200, 42, p.c) + line("M0 170H200M0 180H200M0 191H200", p.a, 2.4);
    },
    barrel(p, r) {
      const x = 92 + r() * 16; let o = "";
      [98, 78, 60, 44].forEach((q, i) => o += C(x + i * 2, 100, q, i % 2 ? p.bg : p.a));
      return o + C(x + 8, 100, 31, p.b) + R(x + 4, 92, 8, 27, INK) + C(x + 8, 87, 5, INK) + line(`M${n(x + 10)} 98l15 -4`, INK, 3.4);
    },
    waves(p, r) {
      let o = C(48, 42, 17, PAPER); const w = (y, h, f, s) => P(`M-40 ${y}q30 -${h} 60 0t60 0t60 0t60 0t60 0V210H-40Z`, f, `transform="translate(${n(-s)} 0)"`);
      o += w(96, 40, p.a, r() * 34) + `<g transform="rotate(${n(-22 + r() * 10)} 128 104)">` + poly([[92, 104], [168, 104], [152, 124], [106, 124]], INK) + R(112, 86, 34, 18, PAPER) + R(120, 72, 8, 16, INK) + "</g>";
      return o + w(134, 46, p.b, 30 + r() * 24) + w(172, 36, p.c, r() * 34);
    },
    reel(p, r) {
      let o = C(100, 100, 78, p.a); const t0 = r() * 1.2;
      for (let i = 0; i < 5; i++) { const t = t0 + i * 1.25664; o += C(100 + 45 * Math.cos(t), 100 + 45 * Math.sin(t), 18, p.bg); }
      return o + C(100, 100, 9, p.b) + R(100, 172, 110, 7, p.a);
    }
  };

  // Genre -> pictures and color sets: [background, title color, a, b, c]
  const GENRES = {
    "Comedy": { pics: ["bounce", "tiles", "grin"], inks: [["#7cc0cf", INK, "#dd4a33", PAPER, "#223a6b"], ["#f09aa8", INK, "#c5352c", PAPER, "#223a6b"], ["#dd4a33", PAPER, "#f3b72f", PAPER, INK], [PAPER, INK, "#1f7a78", "#f0913a", "#dd4a33"], ["#1f7a78", PAPER, "#f3b72f", "#f09aa8", INK], ["#ee8a3a", INK, "#23407a", PAPER, "#b3281f"]] },
    "Drama": { pics: ["window", "alone", "stairs"], inks: [["#d9c3a0", INK, "#8c3b2a", "#f8f1e0", "#c8663f"], ["#3f4a68", PAPER, "#8f9fc4", "#f0c27b", "#e58a6a"], ["#7a3b3f", PAPER, "#d98a66", "#f0c79b", "#f3b72f"], ["#8fb0a5", INK, "#33564f", "#f4e6c2", "#c8573a"]] },
    "Sci-fi": { pics: ["planet", "portal", "orbit"], inks: [["#14203f", PAPER, "#f0913a", "#e9d8a6", "#6fb7c9"], ["#0f3b46", PAPER, "#e4572e", "#f3d9a0", "#55b5a6"], ["#2b1a45", PAPER, "#ef6f9d", "#f3b72f", "#7fb8d8"], ["#c8432b", PAPER, "#1b1620", "#f3b72f", "#f3d9a0"]] },
    "Thriller": { pics: ["spiral", "keyhole", "stairs"], inks: [["#e4572e", INK, INK, PAPER, "#f3b72f"], [PAPER, INK, "#b8202f", "#2f4858", INK], ["#2f4858", PAPER, "#e4572e", "#a9c2c9", "#f3d9a0"], ["#b9c4a4", INK, "#26343b", "#c8402c", PAPER]] },
    "Sports": { pics: ["lanes", "field"], inks: [["#2f7d4f", PAPER, PAPER, "#f3b72f", INK], ["#c65a2e", PAPER, "#f6dcb4", INK, PAPER], ["#2a5fa5", PAPER, PAPER, "#ee6a3a", INK]] },
    "Musical": { pics: ["staff", "spotlight"], inks: [["#b5274a", PAPER, "#f3b72f", "#f3c3b0", INK], ["#1d3b6e", PAPER, "#ef7f6d", "#e9d8a6", INK], ["#f0b04a", INK, "#8e2a52", PAPER, INK]] },
    "Horror": { pics: ["door", "teeth"], inks: [["#17101a", "#f0dfd2", "#c9252b", "#f0dfd2", "#5a1620"], ["#8f1420", PAPER, "#17101a", PAPER, INK], ["#22322b", "#eaf0d8", "#a9c46c", "#0f1613", INK]] },
    "Superhero": { pics: ["burst"], inks: [["#1f4fa3", PAPER, "#2f68c9", "#e23b2e", "#f7c531"], ["#d42c2c", PAPER, "#e8553f", "#f7c531", INK], ["#241d2c", PAPER, "#3a3045", "#f7c531", "#241d2c"], ["#2f7d4f", PAPER, "#3f9863", "#f3e6c0", "#7a2f8f"]] },
    "War": { pics: ["beams"], inks: [["#5b6142", PAPER, "#e6dcae", "#e0a04a", "#2e3324"], ["#3c4a55", PAPER, "#dfe5dc", "#e0b25a", "#1c242b"], ["#a5562f", PAPER, "#f3d9a0", "#f3d9a0", "#3a1f18"]] },
    "Family": { pics: ["house", "bounce"], inks: [["#8fc7b5", INK, "#e4572e", PAPER, "#2f7d4f"], ["#f2c7a0", INK, "#c5352c", "#f0913a", "#4d7f8c"], ["#5f94c4", INK, "#f6efe2", "#f7d158", "#2f6b4a"]] },
    "Adventure": { pics: ["peaks", "compass"], inks: [["#e8a04a", INK, "#b5482c", "#6d2c2c", "#f8e2b0"], ["#2e7f8c", PAPER, "#1c4f5c", "#e9b75a", "#e4572e"], ["#c9d2a2", INK, "#4d7352", "#2c4a3c", "#e4572e"]] },
    "Romance": { pics: ["pair", "stroll"], inks: [["#f2b6b8", INK, "#d63c53", "#5f3b7a", "#8e2446"], ["#3b2a5c", PAPER, "#ef6f7f", "#f3b76a", "#fbe3c4"], [PAPER, INK, "#e4672e", "#1f7a78", "#4a2a3a"], ["#86b7c4", INK, "#f6e7c8", "#c94a4f", "#7a2440"]] },
    "Action": { pics: ["blast", "slashes"], inks: [["#e23b2e", PAPER, "#1b1620", "#f7b52c", PAPER], ["#1b1620", PAPER, "#e23b2e", "#f7852c", "#fbe08a"], ["#f2a324", INK, "#c8281e", "#1b1620", PAPER], ["#24506b", PAPER, "#f0913a", "#f7d158", "#e23b2e"]] },
    "Crime": { pics: ["blinds", "lineup"], inks: [["#23313f", PAPER, "#e9d8a6", "#c8402c", "#6f8699"], ["#a83429", PAPER, "#f3c79b", "#1b1620", "#5a1a1a"], ["#c9bfa6", INK, "#4b4a52", "#b3281f", "#2a2830"]] },
    "Fantasy": { pics: ["castle", "crescent"], inks: [["#3f2a63", PAPER, "#f3c65b", "#6a4b95", "#221640"], ["#1d4e5f", PAPER, "#e9c46a", "#2f7a7a", "#12323e"], ["#7a2f55", PAPER, "#f6c9a0", "#a24a6c", "#3a142c"]] },
    "Animation": { pics: ["frames", "blocks"], inks: [["#4fb0cf", INK, "#f7c531", "#e4572e", PAPER], ["#f06a5d", INK, PAPER, "#f7c531", "#2d5fa0"], ["#7cc47f", INK, "#f7c531", "#d8412f", PAPER], ["#2d4f93", PAPER, "#f08a9b", "#f7c531", "#58b7a8"]] },
    "Western": { pics: ["mesa"], inks: [["#e8a35a", INK, "#a63c1e", "#fbe3b0", "#5e2114"], ["#8fb8bd", INK, "#b4552e", "#f6d58a", "#6b2f1c"]] },
    "Spy": { pics: ["barrel"], inks: [[PAPER, INK, INK, "#c8202e", INK], ["#13202e", PAPER, "#8fa8b8", "#e0b25a", INK], ["#b8202f", PAPER, "#1b1620", PAPER, INK]] },
    "Disaster": { pics: ["waves"], inks: [["#e08a5a", INK, "#7fb7c4", "#2f7f96", "#16425b"], ["#5b7f94", PAPER, "#8fb5c2", "#2c5a74", "#122f42"]] },
    "Film": { pics: ["reel"], inks: [["#cfc6d6", INK, INK, "#d8412f", INK]] }
  };

  /* ---------- title setting ---------- */
  // Best split of words into k lines (shortest longest line).
  function wrap(words, k) {
    if (k === 1) return [words.join(" ")];
    let best = null;
    for (let i = 1; i <= words.length - k + 1; i++) {
      const rest = wrap(words.slice(i), k - 1), all = [words.slice(0, i).join(" "), ...rest], w = Math.max(...all.map(wide));
      if (!best || w < best.w) best = { w, all };
    }
    return best.all;
  }
  // Rough width of a line of condensed capitals, in ems. Generous, so fallback fonts fit too.
  const wide = t => { let w = 0; for (const c of t) w += "MW".includes(c) ? .7 : "I1.,:;!'’|".includes(c) ? .27 : c === " " ? .24 : c === "–" || c === "-" ? .4 : .53; return w; };
  function setLines(text, width, height, max) {
    const words = text.toUpperCase().split(/\s+/).filter(Boolean);
    let best = null;
    for (let k = 1; k <= Math.min(words.length, 5); k++) {
      const lines = wrap(words, k), len = Math.max(...lines.map(wide));
      const size = Math.min(max, width / len, height / (k * .92));
      if (!best || size > best.size + .5) best = { lines, size };
    }
    return best;
  }
  function setTitle(title) {
    const i = title.indexOf(": ");
    const main = i > 0 ? title.slice(0, i) : title, sub = i > 0 ? title.slice(i + 2) : "";
    const S = sub ? setLines(sub, 176, sub.length > 40 ? 32 : 22, 13) : null;
    const M = setLines(main, 176, 70 - (S ? S.lines.length * S.size * .98 + 4 : 0), 42);
    const out = []; let y = 208;
    for (const t of M.lines) { y += M.size * .92; out.push({ t, y: y - M.size * .1, size: M.size }); }
    if (S) { y += 4; for (const t of S.lines) { y += S.size * 1.0; out.push({ t, y: y - S.size * .1, size: S.size }); } }
    return out;
  }

  const FONT = `font-family="'Avenir Next Condensed','DIN Condensed',Bahnschrift,'Roboto Condensed',sans-serif-condensed,'Arial Narrow',Impact,sans-serif" font-stretch="75%" style="font-stretch:75%" font-weight="700"`;
  const barW = (t, size) => Math.min(180, Math.max(size * .8, wide(t) * size + 2));

  function mystery(r) {
    // The yellow sheet: a page of plot with every line blacked out.
    let o = "", y = 22;
    while (y < 176) {
      const h = 11; let x = 14; const end = y > 150 ? 70 + r() * 60 : 186;
      while (x < end - 12) { const w = Math.min(end - x, 18 + r() * 62); if (r() > .16) o += R(x, y, w, h, INK); x += w + 6; }
      y += 19;
    }
    return o;
  }

  let uid = 0;
  function svg(movie, known) {
    const k = known || {}, r = rng(seedOf(movie.id || movie.title)), G = GENRES[movie.genre] || GENRES.Film;
    const pic = G.pics[Math.floor(r() * G.pics.length)], ink = G.inks[Math.floor(r() * G.inks.length)], flip = r() > .5;
    const bg = k.genre ? ink[0] : MARK, fg = k.genre ? ink[1] : INK, id = "wp" + (++uid);
    let o = R(0, 0, 200, 300, bg);
    const art = k.genre ? PICS[pic]({ bg: ink[0], a: ink[2], b: ink[3], c: ink[4] }, r) : mystery(r);
    o += `<clipPath id="${id}"><rect width="200" height="200"/></clipPath><g clip-path="url(#${id})" class="pp-art"><g${flip && k.genre ? ' transform="matrix(-1 0 0 1 200 0)"' : ""}>${art}</g></g>`;
    setTitle(String(movie.title)).forEach((l, i) => {
      if (k.title) o += `<text x="12" y="${n(l.y)}" font-size="${n(l.size)}" fill="${fg}" ${FONT}>${esc(l.t)}</text>`;
      if (!k.title || k.wipe) o += R(12, l.y - l.size * .76, barW(l.t, l.size), l.size * .8, fg, `class="pp-bar${k.title ? " wipe" : ""}" style="--i:${i}"`);
    });
    const small = (x, t, anchor, on, w) => on ? `<text x="${x}" y="291" font-size="10" fill="${fg}" text-anchor="${anchor}" ${FONT}>${esc(t)}</text>` : R(anchor === "end" ? x - w : x, 283.5, w, 8, fg);
    o += small(12, movie.year, "start", k.year, 20) + small(188, "Directed by " + movie.director, "end", k.director, 66);
    const label = k.title ? `Poster for ${movie.title}` : "Poster with the title blacked out";
    return `<svg class="pp" viewBox="0 0 200 300" role="img" aria-label="${esc(label)}">${o}</svg>`;
  }

  return { svg, GENRES, PICS, setTitle };
});
