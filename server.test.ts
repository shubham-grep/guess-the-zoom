import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
