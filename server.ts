import Fastify from "fastify";
import cookie from "@fastify/cookie";
import serve from "@fastify/static";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomInt } from "node:crypto";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import catalog from "./catalog.json" with { type: "json" };
import type { Match, Mode, Today, Action } from "./types.ts";

const dayMs = 86400000;
const grace = 7200000;
const photos = new Map(catalog.map((p) => [p.id, p]));
function daily(day: number) {
  function select(tier: Match["tier"], count: number) {
    const ids = catalog
      .filter((photo) => photo.tier === tier)
      .map((photo) => photo.id)
      .sort();
    return Array.from(
      { length: count },
      (_, i) => ids[(day * count + i) % ids.length],
    );
  }
  return {
    easy: select("easy", 3),
    tricky: select("tricky", 3),
    zoomer: select("zoomer", 2),
  };
}
function dailyIds(day: number) {
  return Object.values(daily(day)).flat();
}
type Game = Omit<
  Match,
  | "image"
  | "answer"
  | "tier"
  | "maxScore"
  | "reveal"
  | "zoom"
  | "availablePoints"
  | "canDouble"
> & {
  deck: string[];
  doubleUsed?: boolean[];
};
function shuffle(ids: string[]) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
function start(mode: Mode, day: number): Game {
  const { easy, tricky, zoomer } = daily(day);
  const deck = [
    ...shuffle(easy).slice(0, 2),
    ...shuffle(tricky).slice(0, 2),
    ...shuffle(zoomer).slice(0, mode === "solo" ? 1 : 2),
  ];
  return {
    id: randomUUID(),
    day,
    mode,
    deck,
    doubleUsed: mode === "solo" ? [false] : [false, false],
    revision: 0,
    phase: mode === "solo" ? "guess" : "handoff",
    round: 1,
    total: mode === "solo" ? 5 : 6,
    misses: 0,
    scores: mode === "solo" ? [0] : [0, 0],
  };
}
const zoomLevels = {
  easy: [8, 4, 2.5],
  tricky: [12, 6, 3],
  zoomer: [16, 9, 4],
};
function roundRules(game: Game) {
  const tier = photos.get(game.deck[game.round - 1])!.tier as Match["tier"];
  const player = (game.round - 1) % game.scores.length;
  const canDouble =
    game.phase === "guess" &&
    tier !== "zoomer" &&
    game.misses === 0 &&
    game.doubleUsed?.[player] === false;
  const availablePoints =
    tier === "zoomer"
      ? game.doubleUsed
        ? [10, 7, 4][game.misses]
        : 10
      : 3 - game.misses;
  return {
    tier,
    canDouble,
    availablePoints: game.phase === "guess" ? availablePoints : 0,
    zoom: game.phase === "guess" ? zoomLevels[tier][game.misses] : 1,
  };
}
function view(game: Game): Match {
  const { deck, doubleUsed, ...progress } = game;
  const photo = photos.get(deck[game.round - 1])!;
  // Games saved before Zoomer Shots used eight shuffled standard photos.
  const hasBonus = photos.get(deck[game.total - 1])!.tier === "zoomer";
  const rounds = game.total / game.scores.length;
  const state = {
    ...progress,
    ...roundRules(game),
    maxScore: rounds * 3 + (hasBonus ? 7 : 0) + (doubleUsed ? 3 : 0),
  };
  const reveal = game.phase === "reveal";
  if (reveal || game.phase === "guess") {
    return {
      ...state,
      image: "/api/matches/" + game.id + "/image/" + game.revision,
      answer: reveal ? photo.answers[0] : undefined,
      reveal: reveal ? photo.reveal : undefined,
    };
  }
  return state;
}
function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}
function advance(game: Game, action: Action, guess: unknown) {
  if (game.phase === "handoff" && action === "ready") game.phase = "guess";
  else if (game.phase === "reveal" && action === "next") {
    if (game.round === game.total) game.phase = "done";
    else {
      game.round++;
      game.misses = 0;
      delete game.points;
      delete game.doubled;
      game.phase = game.mode === "solo" ? "guess" : "handoff";
    }
  } else if (
    game.phase === "guess" &&
    (action === "guess" || action === "double" || action === "give-up")
  ) {
    let points = 0;
    const player = (game.round - 1) % game.scores.length;
    if (action !== "give-up") {
      if (typeof guess !== "string" || !normalize(guess) || guess.length > 100)
        return false;
      const rules = roundRules(game);
      if (action === "double") {
        if (!rules.canDouble || !game.doubleUsed) return false;
        game.doubleUsed[player] = true;
        game.doubled = true;
      }
      const photo = photos.get(game.deck[game.round - 1])!;
      if (photo.answers.some((name) => normalize(name) === normalize(guess)))
        points = rules.availablePoints * (game.doubled ? 2 : 1);
      else game.misses++;
    }
    if (points || game.doubled || action === "give-up" || game.misses === 3) {
      game.points = points;
      game.scores[player] += points;
      game.phase = "reveal";
    }
  } else return false;
  game.revision++;
  return true;
}
export function createApp(
  file = "game.sqlite",
  clock = Date.now,
  frontend = true,
) {
  const app = Fastify({ bodyLimit: 4096 });
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS games (browser TEXT, day INTEGER, id TEXT UNIQUE, state TEXT, PRIMARY KEY(browser,day))",
  );
  app.addHook("onClose", async () => db.close());
  app.register(cookie);
  if (frontend)
    app.register(serve, { root: join(import.meta.dirname, "client/dist") });
  const get = (browser: string, day: number) => {
    const row = db
      .prepare("SELECT state FROM games WHERE browser=? AND day=?")
      .get(browser, day);
    return row ? (JSON.parse(String(row.state)) as Game) : undefined;
  };
  function find(browser: string, id: string) {
    const now = clock();
    const row = db
      .prepare("SELECT state FROM games WHERE browser=? AND id=?")
      .get(browser, id);
    if (!row) return;
    const game: Game = JSON.parse(String(row.state));
    if (now < (game.day + 1) * dayMs + grace) return game;
  }
  const image = (id: string, stage: number) =>
    readFile(join(import.meta.dirname, "photos", id + "-" + stage + ".webp"));
  app.register(
    async (api) => {
      api.addHook("onRequest", async (_, reply) => {
        reply.header("Cache-Control", "private, no-store");
      });
      api.get("/today", async (req, reply) => {
        const now = clock(),
          day = Math.floor(now / dayMs);
        const browser = req.cookies.player || randomUUID();
        if (!req.cookies.player)
          reply.setCookie("player", browser, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            maxAge: 31536000,
          });
        const current = get(browser, day),
          prior = get(browser, day - 1);
        return {
          now,
          day,
          reset: (day + 1) * dayMs,
          match: current && view(current),
          previous:
            prior && prior.phase !== "done" && now % dayMs < grace
              ? view(prior)
              : undefined,
          photos: dailyIds(day).map((id) => ({
            id,
            url: "/api/photos/" + day + "/" + id,
          })),
        } satisfies Today;
      });
      api.get<{ Params: { day: string; id: string } }>(
        "/photos/:day/:id",
        async (req, reply) => {
          const day = Math.floor(clock() / dayMs);
          if (
            String(day) !== req.params.day ||
            !dailyIds(day).includes(req.params.id)
          )
            return reply.code(404).send();
          return reply.type("image/webp").send(await image(req.params.id, 0));
        },
      );
      api.post<{ Body: { mode: Mode; day: number } }>(
        "/matches",
        async (req, reply) => {
          const browser = req.cookies.player,
            day = Math.floor(clock() / dayMs);
          if (!browser || !["solo", "duo"].includes(req.body?.mode))
            return reply.code(400).send();
          if (req.body.day !== day) return reply.code(409).send();
          const game = start(req.body.mode, day);
          db.prepare("INSERT OR IGNORE INTO games VALUES(?,?,?,?)").run(
            browser,
            day,
            game.id,
            JSON.stringify(game),
          );
          const existing = get(browser, day)!;
          if (existing.phase === "done")
            return reply
              .code(409)
              .send({ locked: true, reset: (day + 1) * dayMs });
          return view(existing);
        },
      );
      type Route = { Params: { id: string } };
      api.get<Route>("/matches/:id", async (req, reply) => {
        const game = find(req.cookies.player || "", req.params.id);
        return game ? view(game) : reply.code(404).send();
      });
      api.get<{ Params: { id: string; version: string } }>(
        "/matches/:id/image/:version",
        async (req, reply) => {
          const game = find(req.cookies.player || "", req.params.id);
          if (
            !game ||
            !view(game).image ||
            String(game.revision) !== req.params.version
          )
            return reply.code(404).send();
          return reply
            .type("image/webp")
            .send(
              await image(
                game.deck[game.round - 1],
                game.phase === "reveal" ? 3 : game.misses,
              ),
            );
        },
      );
      api.post<
        Route & { Body: { action: Action; revision: number; guess?: string } }
      >("/matches/:id/actions", async (req, reply) => {
        const game = find(req.cookies.player || "", req.params.id);
        if (!game) return reply.code(404).send();
        if (req.body?.revision !== game.revision) return view(game);
        if (!advance(game, req.body.action, req.body.guess))
          return reply.code(400).send();
        game.revision++;
        db.prepare("UPDATE games SET state=? WHERE id=?").run(
          JSON.stringify(game),
          game.id,
        );
        return view(game);
      });
    },
    { prefix: "/api" },
  );
  return app;
}
if (import.meta.main)
  await createApp()
    .listen({
      port: Number(process.env.PORT || 3000),
      host: process.env.HOST || "127.0.0.1",
    })
    .then(console.log);
