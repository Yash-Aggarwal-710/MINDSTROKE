# MINDSTROKE

MINDSTROKE is a multiplayer drawing game. Pairs draw the same prompt on
separate canvases and earn points based on sketch similarity and accuracy.
Rooms support 4, 6, or 8 players, including bots.

[Play MINDSTROKE](https://mindstroke.sprightlyhyssop6.chatgpt.site/)

## Project files

- `app/` contains the lobby, drawing studio, tutorials, and game screens.
- `lib/` contains the game rules and prompt bank.
- `worker/` contains the multiplayer API, bot sketches, and scoring model.
- `drizzle/` contains the D1 database schema migrations.
- `public/` contains the visual assets and font licenses.

## Run locally

Install Node.js 22.13 or newer. From the project folder, install dependencies
and build the Worker.

```sh
npm run install:ci
npm run build
```

Initialize a fresh **local** D1 database. Run these two commands once per fresh
local database.

```sh
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_rooms.sql
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_live_sketches.sql
npm start
```

Open the address that Wrangler prints. Create a room, add three bots, and
start a solo match to test drawing and scoring.

## Hosting

This source uses Vinext, a Cloudflare Worker, and a D1 binding named `DB`.
GitHub can store the repository. The running multiplayer game needs its
backend and database. The existing Sites deployment handles both.
A Vercel frontend would need a backend proxy or a migration of the Worker
API and D1 access.
