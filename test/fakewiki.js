// Stand-in for the Wikipedia API during tests: invented article text in the real response shape.
module.exports = function install(movies) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://en.wikipedia.org/")) return real(url, init);
    const title = new URL(url).searchParams.get("titles");
    const m = movies.find(x => `${x.title} (${x.year} film)` === title);
    const page = !m ? { title, missing: true } : {
      title, fullurl: "https://en.wikipedia.org/wiki/" + encodeURIComponent(title.replace(/ /g, "_")),
      extract: `${m.title} is a ${m.year} American film directed by Alex ${m.director}.\n\n== Plot ==\n` +
        `In the opening scene, Jack Marlowe returns to Riverton after years away. ${m.title.split(":")[0]} is painted on a sign as Marlowe passes. ` +
        `His sister Dana Marlowe meets him at the station, and Dr. Kemp warns them about the storm. ` +
        `Marlowe's old friend "Duke" Ferris offers him a job in the U.S. Navy yard. Later that night, the lights go out across Riverton.\n\n` +
        `== Cast ==\nSam Actor as Jack Marlowe\nPat Player as Dana Marlowe\nLee Star as Ed "Duke" Ferris\nMo Lead as Dr. Kemp\n\n== Production ==\nFilming began.`
    };
    return { ok: true, status: 200, json: async () => ({ query: { pages: [page] } }) };
  };
};
