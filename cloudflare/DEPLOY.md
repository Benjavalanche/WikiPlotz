# Putting WikiPlotz online with Cloudflare

This puts the game on your Cloudflare account as a Worker with a D1 database. Both are free at this size. Online, the game keeps a daily leaderboard and tracks how often each film gets named. Plots are fetched from Wikipedia and cached in the database. Admin edits made at `/?admin` go live right away.

You need Node.js and a Cloudflare account. Run every command below from the `cloudflare` folder inside the WikiPlotz folder.

## One-time setup

1. **Get the plots and build.** From the WikiPlotz folder, run `node tools/fetch_wiki.js`, then `node tools/build.js`, or double-click `update_website.bat`. This caches every film's Wikipedia plot and writes `cloudflare/seed.sql`. You can skip the fetch step because the Worker fetches plots on its own the first time each film comes up, but fetching ahead makes the first games faster and lets you check the redactions first.
2. **Sign in:** `npx wrangler login`
3. **Create the database:** `npx wrangler d1 create wikiplotz`. Copy the `database_id` it prints into `wrangler.toml`, replacing `PASTE_DATABASE_ID_HERE`.
4. **Load the films:** `npx wrangler d1 execute wikiplotz --remote --file=seed.sql`
5. **Set your admin key:** `npx wrangler secret put ADMIN_KEY`, then type a long password. You'll enter it once in the admin console. Optionally also run `npx wrangler secret put HASH_SALT` with any random text. It's used to anonymize players.
6. **Publish:** `npx wrangler deploy`. It prints a `workers.dev` address where the game is live.

## Using your own address

If your domain is already on Cloudflare, add this to `wrangler.toml` and run `npx wrangler deploy` again:

```toml
routes = [{ pattern = "wikiplotz.example.com", custom_domain = true }]
```

Cloudflare creates the DNS record for you.

## Day to day

- **Edit films online** at `https://your-address/?admin`. Changes are live immediately. Tools ▸ Fetch all refreshes plots from Wikipedia.
- **Change the game's look or code:** edit `index.html`, run `node tools/build.js`, then `npx wrangler deploy`. Deploying doesn't touch the database, so scores and edits are kept.
- **Push your local movie list to the site:** rebuild, then run step 4 again. This overwrites online edits to the same films, and it adds films but never removes them. Delete films in the online admin instead.

## What's stored

The database holds the movie list, settings, cached plot text, per-film play counts, and daily scores. For each score it keeps the name the player typed and an anonymous hashed ID. No IP addresses or personal details are stored. Daily scores keep the best result per player per day.
