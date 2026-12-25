# WikiPlotz

**[Play it in your browser](https://benjavalanche.github.io/WikiPlotz/)**

Guess the movie from the opening sentences of its Wikipedia plot, with every name blacked out. It plays like an encyclopedia article: a redacted title, a Plot section with black bars, and an infobox whose rows unlock as clues.

[![The WikiPlotz home page, with a strip of film posters whose titles are blacked out](docs/images/home.png)](https://benjavalanche.github.io/WikiPlotz/)

## The game

Each round shows the start of a film's Wikipedia **Plot** section, one sentence at a time. Character names, actor names and title words are blacked out automatically. Names come from the article's Cast section, plus anything listed for that film in the admin console. Players can keep reading (−2), unlock clues in order: genre, year, director, then cast (−2 each), guess (three tries, −2 per miss), or skip (−7). A correct answer is +10, plus a streak bonus. Guessing right lifts the redactions and links the Wikipedia article.

| Read and guess | The reveal |
|---|---|
| ![A round in progress: two sentences of plot with the names blacked out, and two clues unlocked](docs/images/play.png) | ![The same round after a correct guess, with the names filled in and the poster finished](docs/images/reveal.png) |

Every film has its own poster, drawn by the game. It starts as a yellow sheet of black bars and fills in with each clue: the genre brings the picture and colors, then the year, the director, and finally the title. Films you name are added to the Collection page. The posters are original designs, not the films' real posters.

![The Collection page, showing posters of the films a player has named, sorted by decade](docs/images/collection.png)

Modes: Classic, Against the clock, Multiple choice, and a Daily challenge with the same films for everyone that day. Only the first run of the daily counts for the leaderboard, stats and badges. When the game runs online, it adds a daily leaderboard, "X% of players got this one," and lists of the hardest and easiest films.

## The movie list

`data/movies.json` holds 318 popular films: 20 from the late 1970s, 75 from the 1980s, 125 from the 1990s, and 98 from the 2000s. Each record has the title, other accepted answers, year, director, genre, an optional Wikipedia article name, words to always black out or never black out, and a five-sentence backup summary that starts vague and builds toward the giveaway. The backup is only shown when Wikipedia can't be reached. The previous 2010s and 2020s films are kept in `data/archive/movies_2010s_2020s.json`.

## Three ways to run it

| Version | How | Plots come from | Extras |
|---|---|---|---|
| Local server | Double-click `start_wikiplotz.bat`, then open http://localhost:8765 | Wikipedia, cached in `data/wiki_cache.json` | Admin saves to `data/` with backups, one-click website build, local leaderboard |
| Website file | Upload `web/index.html` to any static host, such as GitHub Pages | Plots cached at build time, otherwise fetched from Wikipedia in the visitor's browser | Works with no server. Stats stay in each browser |
| Cloudflare | See `cloudflare/DEPLOY.md` | Wikipedia, cached in the D1 database | Shared leaderboard and film stats, admin edits go live, admin key |

Opening `index.html` directly from disk can't reach Wikipedia, so it falls back to the backup summaries.

## Admin console

Add `?admin` to the address. It can:

- Edit any film. **Preview the plot** shows the redacted Wikipedia text and lists capitalized words still visible, so one click blacks one out.
- Change scoring and timer settings.
- Use the Tools tab to fetch every plot, export or import the list, and, on the local server, build the website and restore backups.

On Cloudflare the console asks once for the admin key.

## Updating the website

Double-click `update_website.bat`. It fetches plots from Wikipedia in batches (a few minutes for the whole list, with pauses when Wikipedia asks for them), checks the list, and rebuilds `web/index.html` and `cloudflare/seed.sql`. The same steps on the command line are `node tools/fetch_wiki.js`, `node tools/lint.js`, and `node tools/build.js`.

The [online version](https://benjavalanche.github.io/WikiPlotz/) runs on GitHub Pages. It updates itself when a new `web/index.html` is pushed to `main`.

## Files

- `index.html`: the game, the source for the build
- `lib/wiki.js`: fetches Wikipedia, extracts the plot, finds names and redacts them. Shared by every version
- `lib/poster.js`: draws the posters. Colors and pictures for each genre are in the `GENRES` table
- `lib/certs.js`: makes Node trust the certificates your computer trusts, so Wikipedia works behind antivirus web shields and proxies
- `lib/api.js`: the API, shared by the local server and Cloudflare
- `server.js`: local server, no dependencies (Node 18 or later)
- `cloudflare/`: Worker, D1 schema, `wrangler.toml`, generated `seed.sql`, and `DEPLOY.md`
- `tools/`: `fetch_wiki.js`, `lint.js`, `build.js`
- `test/`: tests for the core and the API (`npm test`). They use invented articles in place of Wikipedia
- `web/index.html`: the built website file, generated, so don't edit it by hand
- `data/`: the movie list, settings, plot cache, stats, leaderboard and backups

## Wikipedia text and attribution

Plot text is used under CC BY-SA 4.0. The game credits Wikipedia and links each article once the film is revealed. Keep that credit if the game is public. Requests identify themselves as WikiPlotz, per Wikimedia's API etiquette.

## Known limits

- Names that aren't in an article's Cast section, like places or nicknames, can slip through. Use the admin preview to catch them.
- If every film shows "Wikipedia could not be reached" on Node older than 22.19, an antivirus web shield may be the cause. Update Node.
- A film you add may not match a Wikipedia article automatically. `fetch_wiki.js` lists them, and setting the article name in admin fixes them. All 318 current films match.

## Requirements

Node.js 18 or later for the server, tools and tests. The website file and the Cloudflare Worker need nothing else. Run `npm test` to check the core and the API.
