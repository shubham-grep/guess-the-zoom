# Guess the Zoom

Use Node 24.2+ and npm. Run `npm ci` followed by `npm run dev` and open http://127.0.0.1:3000. Rebuild after client changes with `npm run build`.

## Running and testing

- `npm test` exercises the API with an in-memory database and simulated clock.
- `npm run build` type-checks the project and builds the client.
- `npm run test:browser` plays both modes against the built client using installed Google Chrome and a temporary server.
- `npm start` serves the existing build and API. Set HOST and PORT for the deployment environment. Run one instance with a persistent working directory for game.sqlite.

## Daily game

Each UTC day the server rotates through three easy photos, three tricky photos and two Zoomer Shots. Matches use two easy and two tricky rounds, then one 10-point Zoomer Shot per player. Clues start rotated and monochrome at 8×, 12× or 16×. Color returns on the second guess and orientation on the third. Standard rounds pay 3/2/1, and Zoomer Shots pay 10/7/4. Once per player, a standard first guess can earn double or end the round on a miss. A perfect score is 25 solo or 19 per player in shared play. Each browser gets one solo or shared match per day through a persistent cookie. Clearing the cookie resets that identity. Incomplete games remain available until 02:00 UTC the following day.

Photo sources and accepted guesses are in catalog.json. The four WebP files per ID are ordered from closest crop to full reveal. Keep the catalog and photos directory private to the server. The [cover photo](https://images.unsplash.com/photo-1543466835-00a7907e9de1) and game photos come from Unsplash.

## Deployment security

Serve the game over HTTPS and set `NODE_ENV=production` so the player cookie requires HTTPS even when TLS terminates at a reverse proxy. Protect game.sqlite and its backups. The database contains the cookie signing key and player records.

The server allows 60 match start requests per minute per connecting IP. Players behind a reverse proxy share its limit because the app ignores forwarded IP headers. Apply per-client limits at the proxy as well. Signed cookies protect session integrity, but clearing cookies still starts a new identity.
