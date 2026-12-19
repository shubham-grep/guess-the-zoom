# Guess the Zoom

Use Node 24.2+ and npm. Run `npm ci` followed by `npm run dev` and open http://127.0.0.1:3000. Rebuild after client changes with `npm run build`.

## Running and testing

- `npm test` exercises the API with an in-memory database and simulated clock.
- `npm run build` type-checks the project and builds the client.
- `npm run test:browser` plays both modes against the built client using installed Google Chrome and a temporary server.
- `npm start` serves the existing build and API. Set HOST and PORT for the deployment environment. Run one instance with a persistent working directory for game.sqlite.

## Daily game

Each UTC day the server rotates through three easy photos, three tricky photos and two Zoomer Shots. Matches use two easy and two tricky rounds, then one 10-point Zoomer Shot per player. A perfect score is 22 solo or 16 per player in shared play. Each browser gets one solo or shared match per day through a persistent cookie. Clearing the cookie resets that identity. Incomplete games remain available until 02:00 UTC the following day.

Photo sources and accepted guesses are in catalog.json. The four WebP files per ID are ordered from closest crop to full reveal. Keep the catalog and photos directory private to the server. The [cover photo](https://images.unsplash.com/photo-1543466835-00a7907e9de1) and game photos come from Unsplash.
