import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import catalog from "./catalog.json" with { type: "json" };
import { createApp } from "./server.ts";
import type { Today, Match, Action } from "./types.ts";

test("daily games and private reveals", async (t) => {
  let now = Date.UTC(2026, 11, 19, 23, 59, 59);
  const app = createApp(":memory:", () => now, false);
  t.after(() => app.close());
  const first = await app.inject("/api/today");
  const cookies = { player: first.cookies[0].value };
  const today: Today = first.json();
  const get = (url: string) => app.inject({ url, cookies });
  const post = (url: string, payload: object) =>
    app.inject({ method: "POST", url, cookies, payload });
  const start = (mode: string, day = today.day) =>
    post("/api/matches", { day, mode });
  assert.equal(today.photos.length, 8);
  assert.equal(
    (await get("/api/photos/" + today.day + "/unknown")).statusCode,
    404,
  );
  const starts = await Promise.all([start("solo"), start("duo")]);
  let game: Match = starts[0].json();
  assert.deepEqual(game, starts[1].json());
  const act = async (action: Action, guess?: string) => {
    game = (
      await post("/api/matches/" + game.id + "/actions", {
        revision: game.revision,
        action,
        guess,
      })
    ).json();
  };
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    assert.equal(game.answer, undefined);
    assert.equal(game.reveal, undefined);
    assert.equal(game.maxScore, 25);
    assert.equal(game.zoom, [8, 8, 12, 12, 16][i]);
    assert.equal(game.availablePoints, i === 4 ? 10 : 3);
    assert.equal(game.tier, ["easy", "easy", "tricky", "tricky", "zoomer"][i]);
    assert.equal("deck" in game, false);
    const image = game.image!;
    assert.equal((await app.inject(image)).statusCode, 404);
    const crop = (await get(image)).rawPayload;
    const photo = catalog.find((p) =>
      readFileSync("photos/" + p.id + "-0.webp").equals(crop),
    )!;
    assert.ok(today.photos.some((p) => p.id === photo.id));
    seen.add(photo.id);
    const url = "/api/matches/" + game.id + "/actions";
    assert.equal(
      (
        await post(url, {
          action: "guess",
          revision: game.revision,
          guess: " ",
        })
      ).statusCode,
      400,
    );
    for (let j = 0; j < i && i < 4; j++) {
      const revision = game.revision;
      await act("guess", "wrong");
      assert.deepEqual(
        (await post(url, { revision, action: "guess", guess: "wrong" })).json(),
        game,
      );
      assert.equal(game.misses, j + 1);
    }
    if (i < 3)
      await act(
        "guess",
        "  " + photo.answers.at(-1)!.toUpperCase().replaceAll(" ", "   ") + " ",
      );
    if (i === 4) {
      await act("guess", "wrong");
      await act("guess", "wrong");
      await act("guess", photo.answers[0]);
      assert.equal(game.reveal, photo.reveal);
    }
    assert.equal(game.points, i === 4 ? 4 : Math.max(0, 3 - i));
    assert.equal(game.answer, photo.answers[0]);
    assert.equal((await get(image)).statusCode, 404);
    await act("next");
  }
  assert.equal(seen.size, 5);
  assert.deepEqual(game.scores, [10]);
  assert.equal((await start("duo")).statusCode, 409);
  now += 1000;
  const next: Today = (await get("/api/today")).json();
  assert.ok(
    next.photos.every((p) => !today.photos.some((old) => old.id === p.id)),
  );
  assert.equal((await get(today.photos[0].url)).statusCode, 404);
  game = (await start("duo", next.day)).json();
  now += 86400000;
  assert.equal((await get("/api/today")).json().previous.id, game.id);
  for (let i = 0; i < 6; i++) {
    assert.equal(game.phase, "handoff");
    assert.equal(game.image, undefined);
    await act("ready");
    assert.equal(game.maxScore, 19);
    assert.equal(
      game.tier,
      ["easy", "easy", "tricky", "tricky", "zoomer", "zoomer"][i],
    );
    assert.equal(game.canDouble, i < 2);
    if (i < 2) {
      const crop = (await get(game.image!)).rawPayload;
      const photo = catalog.find((p) =>
        readFileSync("photos/" + p.id + "-0.webp").equals(crop),
      )!;
      await act("double", i === 0 ? photo.answers[0] : "incorrect");
      assert.equal(game.phase, "reveal");
      assert.equal(game.points, i === 0 ? 6 : 0);
      assert.equal(game.doubled, true);
    } else if (i < 4) {
      assert.equal(
        (
          await post("/api/matches/" + game.id + "/actions", {
            revision: game.revision,
            action: "double",
            guess: "wrong",
          })
        ).statusCode,
        400,
      );
      await act("give-up");
    } else {
      const crop = (await get(game.image!)).rawPayload;
      const photo = catalog.find((p) =>
        readFileSync("photos/" + p.id + "-0.webp").equals(crop),
      )!;
      if (i === 5) await act("guess", "wrong");
      await act("guess", photo.answers[0]);
      assert.equal(game.points, i === 4 ? 10 : 7);
    }
    await act("next");
  }
  assert.equal(game.phase, "done");
  assert.deepEqual(game.scores, [16, 7]);
  game = (await start("solo", next.day + 1)).json();
  now += 93600000;
  assert.equal((await get("/api/matches/" + game.id)).statusCode, 404);
});

test("one deadline per photo, including retries and reloads", async (t) => {
  let now = Date.UTC(2026, 11, 19);
  const app = createApp(":memory:", () => now, false);
  t.after(() => app.close());
  for (const mode of ["solo", "duo"]) {
    const first = await app.inject("/api/today");
    const cookies = { player: first.cookies[0].value };
    const get = (url: string) => app.inject({ url, cookies });
    const post = async (url: string, payload: object): Promise<Match> =>
      (await app.inject({ method: "POST", url, cookies, payload })).json();
    let game = await post("/api/matches", { mode, day: first.json().day });
    const url = "/api/matches/" + game.id;
    const act = async (action: Action, guess?: string) => {
      game = await post(url + "/actions", {
        action,
        guess,
        revision: game.revision,
      });
    };
    if (mode === "duo") {
      assert.equal(game.deadline, undefined);
      now += 30000;
      await act("ready");
    }
    const deadline = now + 15000;
    assert.equal(game.deadline, deadline);
    const crop = (await get(game.image!)).rawPayload;
    const answer = catalog.find((p) =>
      readFileSync("photos/" + p.id + "-0.webp").equals(crop),
    )!.answers[0];
    now += 9000;
    await act("guess", "wrong");
    assert.equal(game.deadline, deadline);
    assert.equal((await get("/api/today")).json().match.deadline, deadline);
    now = deadline;
    await act("guess", answer);
    assert.equal(game.phase, "reveal");
    assert.equal(game.answer, answer);
    assert.equal(game.points, 0);
    assert.equal(game.timedOut, true);
    assert.equal(game.scores[0], 0);
    assert.deepEqual((await get(url)).json(), game);
    await act("next");
    if (mode === "duo") await act("ready");
    assert.equal(game.timedOut, undefined);
    assert.equal(game.deadline, now + 15000);
    now += 16000;
    assert.equal((await get("/api/today")).json().match.timedOut, true);
  }
});

test("signed sessions, browser policy and match start limits", async (t) => {
  let now = Date.UTC(2026, 11, 19);
  const app = createApp(":memory:", () => now, false);
  t.after(() => app.close());
  const first = await app.inject("/api/today");
  assert.match(
    String(first.headers["content-security-policy"]),
    /frame-ancestors 'none'/,
  );
  assert.equal(first.cookies[0].httpOnly, true);
  const player = first.cookies[0].value;
  const start = (token: string, site = "same-origin") =>
    app.inject({
      method: "POST",
      url: "/api/matches",
      cookies: { player: token },
      headers: { "sec-fetch-site": site },
      payload: { mode: "solo", day: first.json().day },
    });
  assert.equal((await start(player, "cross-site")).statusCode, 403);
  assert.equal((await start(player + "x")).statusCode, 400);
  const game = (await start(player)).json();
  const invalid = { player: player.split(".")[0] };
  for (const url of ["/api/matches/" + game.id, game.image])
    assert.equal((await app.inject({ url, cookies: invalid })).statusCode, 404);
  assert.equal(
    (await app.inject({ url: "/api/today", cookies: invalid })).json().match,
    undefined,
  );
  for (let i = 1; i < 60; i++)
    assert.equal((await start(player)).statusCode, 200);
  assert.equal((await start(player)).statusCode, 429);
  now += 60000;
  assert.equal((await start(player)).statusCode, 200);
});

test("legacy games upgrade once and signed cookies survive restarts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "zoom-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const clock = () => Date.UTC(2026, 11, 19);
  const app = createApp(file, clock, false);
  const first = await app.inject("/api/today");
  const game = (
    await app.inject({
      method: "POST",
      url: "/api/matches",
      cookies: { player: first.cookies[0].value },
      payload: { mode: "duo", day: first.json().day },
    })
  ).json();
  await app.close();
  const legacy = { player: randomUUID() };
  const db = new DatabaseSync(file);
  db.prepare("UPDATE games SET browser=?").run(legacy.player);
  db.close();
  const second = createApp(file, clock, false);
  const upgraded = await second.inject({ url: "/api/today", cookies: legacy });
  assert.equal(upgraded.json().match.id, game.id);
  assert.equal(
    (await second.inject({ url: "/api/today", cookies: legacy })).json().match,
    undefined,
  );
  await second.close();
  const third = createApp(file, clock, false);
  const resumed = await third.inject({
    url: "/api/today",
    cookies: { player: upgraded.cookies[0].value },
  });
  await third.close();
  assert.equal(resumed.json().match.id, game.id);
});
