import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ScanSearch,
  CircleHelp,
  Timer,
  ArrowRight,
  UserRound,
  UsersRound,
  CalendarDays,
  X,
  Check,
  Trophy,
  LockKeyhole,
  Maximize,
  RefreshCw,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/space-grotesk";
import "./style.css";
import cover from "./cover.webp";
import type { Match, Today, Mode, Action } from "../types";

async function api<T>(route: string, data?: object): Promise<T> {
  const response = await fetch(
    "/api/" + route,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!response.ok) throw Error("Request failed");
  return response.json();
}
function best() {
  try {
    return Number(localStorage.getItem("best") || 0);
  } catch {
    return 0;
  }
}
function App() {
  const [today, setToday] = useState<Today>();
  const [game, setGame] = useState<Match>();
  const [mode, setMode] = useState<Mode>("solo");
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [now, setNow] = useState(Date.now);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<Match | undefined>(undefined);
  const pending = useRef(false);
  function show(match?: Match) {
    active.current = match;
    setGame(match);
    setGuess("");
    setImageError(false);
    if (match?.phase === "done" && match.mode === "solo") {
      try {
        localStorage.setItem("best", String(Math.max(best(), match.scores[0])));
      } catch {}
    }
  }
  async function run(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await task();
      setError(false);
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function refresh() {
    return run(async () => {
      const data = await api<Today>("today");
      setToday(data);
      setNow(data.now);
      if (active.current) {
        const match = [data.match, data.previous].find(
          (item) => item?.id === active.current?.id,
        );
        if (match?.revision !== active.current.revision || imageError)
          show(match);
      }
    });
  }
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    if (!today) return;
    const offset = today.now - Date.now();
    const timer = setInterval(() => {
      const time = Date.now() + offset;
      setNow(time);
      if (
        time >= today.reset ||
        (today.previous && time >= today.reset - 22 * 3600000)
      )
        refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [today]);
  function play() {
    if (today)
      run(async () =>
        show(await api<Match>("matches", { mode, day: today.day })),
      );
  }
  function act(action: Action) {
    if (!game) return;
    run(async () => {
      const result = await api<Match>("matches/" + game.id + "/actions", {
        action,
        guess,
        revision: game.revision,
      });
      show(result);
      if (result.phase === "done") setToday(await api<Today>("today"));
    });
  }
  const remaining = Math.max(
    0,
    Math.ceil(((today?.reset || now) - now) / 1000),
  );
  const countdown = [
    Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  const date = new Date((today?.day || 0) * 86400000).toLocaleDateString(
    "en-US",
    { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" },
  );
  const result =
    game?.phase === "done"
      ? game
      : !game && today?.match?.phase === "done"
        ? today.match
        : undefined;
  const home = () => {
    show();
    refresh();
  };
  const player = game ? ((game.round - 1) % 2) + 1 : 1;
  return (
    <>
      <header>
        <button className="brand" onClick={home} disabled={busy}>
          <ScanSearch />
          Guess the Zoom
        </button>
        <button className="help" onClick={() => dialog.current?.showModal()}>
          <CircleHelp size={18} />
          How to play
        </button>
      </header>
      <main>
        {error ? (
          <section role="alert">
            <p>Couldn’t sync your game. Check your connection and retry.</p>
            <button className="primary" onClick={refresh}>
              <RefreshCw />
              Retry
            </button>
          </section>
        ) : !today ? (
          <p>Loading today’s game…</p>
        ) : (
          <>
            {today.previous && !game && (
              <button className="prior" onClick={() => show(today.previous)}>
                Resume yesterday’s game before 02:00 UTC <ArrowRight />
              </button>
            )}
            {result ? (
              <section className="center">
                <Trophy size={54} color="var(--lime)" />
                <h2>
                  {result.mode === "solo"
                    ? result.scores[0] + " / " + result.maxScore
                    : result.scores[0] === result.scores[1]
                      ? "It’s a tie!"
                      : "Player " +
                        (result.scores[0] > result.scores[1] ? 1 : 2) +
                        " wins!"}
                </h2>
                <p>
                  {result.mode === "solo"
                    ? "Personal best · " +
                      Math.max(best(), result.scores[0]) +
                      " / " +
                      result.maxScore
                    : "Player 1 · " +
                      result.scores[0] +
                      "   /   Player 2 · " +
                      result.scores[1]}
                </p>
                {result.day === today.day ? (
                  <strong>
                    <LockKeyhole size={18} /> You’ve played today
                  </strong>
                ) : (
                  <button className="primary" onClick={home}>
                    Today’s game <ArrowRight />
                  </button>
                )}
              </section>
            ) : !game ? (
              <section className="home">
                <article>
                  <strong className="date">
                    <CalendarDays size={16} />
                    Daily challenge <span> / </span>
                    {date}
                  </strong>
                  <h1>
                    Guess the
                    <br />
                    <em>Zoom</em>
                  </h1>
                  <p>
                    Guess the object as the photo zooms out. Finish with a{" "}
                    <b className="bonus">10-point Zoomer Shot</b> per player.
                  </p>
                  {today.match ? (
                    <button
                      className="primary"
                      onClick={() => show(today.match)}
                    >
                      Resume round {today.match.round} <ArrowRight />
                    </button>
                  ) : (
                    <>
                      <div className="modes">
                        {(["solo", "duo"] as const).map((m) => (
                          <button
                            key={m}
                            aria-pressed={mode === m}
                            onClick={() => setMode(m)}
                          >
                            {m === "solo" ? <UserRound /> : <UsersRound />}
                            <span>
                              {m === "solo" ? "Solo" : "Two players"}
                              <small>{m === "solo" ? 5 : 6} rounds</small>
                            </span>
                            <i>
                              {mode === m && (
                                <Check size={12} strokeWidth={4} />
                              )}
                            </i>
                          </button>
                        ))}
                      </div>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={play}
                      >
                        Start game <ArrowRight />
                      </button>
                      <small className="note">
                        One game per day across both modes
                      </small>
                    </>
                  )}
                </article>
                <div className="stack">
                  <div className="snapshot">
                    <img src={cover} alt="Close-up of a puppy’s nose" />
                    <div className="frame" />
                    <span>
                      <Maximize size={16} /> 2.5×
                    </span>
                  </div>
                  <b>?</b>
                </div>
              </section>
            ) : game.phase === "handoff" ? (
              <section className="center">
                <strong>Round {game.round} of 6</strong>
                <h2>Player {player}</h2>
                <p>Pass the device to Player {player}.</p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => act("ready")}
                >
                  I’m ready <ArrowRight />
                </button>
              </section>
            ) : (
              <section className="play">
                <div className="stats">
                  <strong>
                    Round {game.round} / {game.total}
                  </strong>
                  {game.mode === "duo"
                    ? "P1 · " + game.scores[0] + "   P2 · " + game.scores[1]
                    : game.scores[0] + " pts"}
                </div>
                <div className={"tier " + game.tier}>
                  {game.tier === "zoomer"
                    ? "Zoomer Shot · 10 pts"
                    : game.tier === "easy"
                      ? "Easy"
                      : "Tricky"}
                </div>
                {imageError ? (
                  <button className="primary" onClick={refresh}>
                    Retry photo
                  </button>
                ) : (
                  <div className="photo">
                    <img
                      key={game.image}
                      src={game.image}
                      onError={() => setImageError(true)}
                      onLoad={() => setLoaded(game.image!)}
                      alt={game.answer || "Zoomed mystery object"}
                    />
                    <span>
                      {game.answer
                        ? 1
                        : (game.tier === "zoomer" ? [12, 6, 3] : [4, 2.5, 1.5])[
                            game.misses
                          ]}
                      ×
                    </span>
                  </div>
                )}
                <div aria-live="polite">
                  {game.phase === "reveal" ? (
                    <>
                      <h3>
                        {game.answer} · +{game.points} pts
                      </h3>
                      {game.reveal && <p className="clue">{game.reveal}</p>}
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => act("next")}
                      >
                        {game.round === game.total
                          ? "See results"
                          : "Next round"}
                        <ArrowRight />
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        {game.mode === "duo" ? "Player " + player + " · " : ""}
                        {game.misses ? "Zoomed out! " : "What is it? "}
                        {3 - game.misses}{" "}
                        {game.misses === 2 ? "guess" : "guesses"} left
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          act("guess");
                        }}
                      >
                        <input
                          key={game.revision}
                          autoFocus
                          value={guess}
                          aria-label="Your guess"
                          maxLength={100}
                          onChange={(e) => setGuess(e.target.value)}
                          placeholder="Type your guess…"
                        />
                        <button
                          className="primary"
                          disabled={
                            !guess.trim() || busy || loaded !== game.image
                          }
                        >
                          Guess
                        </button>
                      </form>
                      <button
                        className="give"
                        disabled={busy || loaded !== game.image}
                        onClick={() => act("give-up")}
                      >
                        Give up
                      </button>
                    </>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
      <footer>
        <Timer size={17} /> Next game in <time>{countdown}</time>
      </footer>
      <dialog ref={dialog}>
        <button
          className="close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h3>How to play</h3>
        <p>
          Guess the object in each photo. You have three tries. Every miss
          reveals more of the picture.
        </p>
        <p>
          Easy and Tricky rounds earn 3, 2 or 1 point based on your attempt.
          Each player ends with a Zoomer Shot at 12×. Guess it on any try for 10
          points. Give up to reveal the answer for zero points.
        </p>
        <p>
          Play five rounds solo or share six alternating turns with a friend.
          Starting either mode uses your daily game in this browser. New photos
          arrive at midnight UTC.
        </p>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
