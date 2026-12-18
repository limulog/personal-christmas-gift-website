# Deploy LimuLog on Cloudflare (free plan)

Result: a permanent `https://limulog.<your-name>.workers.dev` link that works when your laptop is off.
The website files are served as static assets and the API runs in one Worker with a D1 (SQLite) database.
Your original `database/limulog.db` is never modified. The export step also saves a backup in `backups/`.

## Free plan limits (Cloudflare docs, checked Dec 2026)
- D1 Free: 5 million rows read / day, 100,000 rows written / day, 5 GB storage. Cloudflare states the Free plan always includes D1.
- Workers Free: 10 ms CPU per request and a daily request cap on the Worker (the API). Static website files are served without running the Worker.
- This site is a two-person site. It uses a tiny fraction of that. Check the Cloudflare dashboard (Workers & Pages / D1) to see your usage.
- No credit card is needed for these services.

## One-time setup (run in the project folder, in the VS Code terminal)

1. `npm install`
2. `npx wrangler login`   (a browser opens, click Allow)
3. `npm run cf:db:create`
   It prints a `database_id`. If wrangler asks to add it to your config, answer yes. Otherwise open `wrangler.toml` and replace `PASTE-YOUR-DATABASE-ID-HERE` with it.
4. `npm run cf:db:schema`   (creates the tables in the cloud database; answer `y`)
5. `npm run cf:export`
   Reads `database/limulog.db` (a copy of it), saves a backup in `backups/`, and writes `migration-data.sql`.
   It prints your balance, activities done and real-life kisses so you can compare.
6. `npm run cf:db:import`   (answer `y`). Do this BEFORE the first visit and only once. A second attempt is refused on purpose.
7. Secrets (type them when asked; you will not see them on screen). If wrangler asks "create a new Worker?", answer `y`.
   - `npx wrangler secret put ADMIN_PASSWORD`   (your owner password for /admin and real-life kisses)
   - `npx wrangler secret put APP_SECRET`   (a long random text. Make one with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - Only if your secret date is NOT 10 February 2026: `npx wrangler secret put ENTRANCE_PASSWORD`  (digits only, e.g. 10022026)
8. `npm run cf:deploy`
   It prints your link. The first time, Cloudflare may ask you to pick a `workers.dev` name.
9. Open the link and enter your secret date.

## Updating later
Change files, run `npm run cf:deploy`. Your data lives in D1, so deploying never touches it.
Do NOT run the import (step 6) again.

## Optional: deploy from GitHub
Do steps 1 to 7 once from your laptop (database, import, secrets). Then in the Cloudflare dashboard: Workers & Pages, Create, Connect to Git, choose the repository. Deploy command: `npx wrangler deploy`. Every push redeploys. `.gitignore` already keeps your database, `.env`, backups and `migration-data.sql` out of git. Do not remove those lines.

## Local test before deploying
`npm run cf:dev` runs the whole site on Cloudflare's local runtime (copy `.dev.vars.example` to `.dev.vars` first).
`npm run test:worker` runs the automated tests. Add `LIMULOG_REAL_DB=database/limulog.db` to also test importing your own data.

## What changed compared with the Node version
- `src/worker/` is the same logic as `src/database.js` and `src/routes/*`, rewritten for D1 (BigInt maths and TEXT balances are unchanged).
- Admin sessions are signed cookies (a Worker has no memory between requests). Login throttling is stored in D1.
- The entrance date is stored as a keyed HMAC (the old scrypt hash is too slow for the free plan's 10 ms CPU limit). It is still checked only on the server.
- Schema: same tables, plus a `rate_limits` table and a UNIQUE index on `kiss_transactions.balance_before` (D1 has no interactive transactions; this makes the database itself reject two simultaneous spends from the same balance).
- The Node server (`npm start`) still works for local use.
