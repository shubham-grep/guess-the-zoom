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
  const [double, setDouble] = useState(false);
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [now, setNow] = useState(Date.now);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<Match | undefined>(undefined);
  const clockOffset = useRef(0);
  const pending = useRef(false);
  function show(match?: Match) {
    active.current = match;
    setGame(match);
    setGuess("");
    setDouble(false);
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
      clockOffset.current = data.now - Date.now();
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
    let retryAt = 0;
    const timer = setInterval(
      () => {
        const time = Date.now() + clockOffset.current;
        setNow(time);
        if (
          (game?.deadline !== undefined &&
            time >= game.deadline &&
            time >= retryAt) ||
          time >= today.reset ||
          (today.previous && time >= today.reset - 22 * 3600000)
        ) {
          retryAt = time + 1000;
          refresh();
        }
      },
      game?.deadline ? 100 : 1000,
    );
    return () => clearInterval(timer);
  }, [today, game?.deadline]);
  const seconds =
    game?.deadline === undefined
      ? undefined
      : Math.max(0, Math.min(15, Math.ceil((game.deadline - now) / 1000)));
  const expired = seconds === 0;
  function play() {
    if (today)
      run(async () =>
        show(await api<Match>("matches", { mode, day: today.day })),
      );
  }
  function act(action: Action) {
    if (!game || expired) return;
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
                    You have 15 seconds per photo. Risk double points or save
                    your shot for later. Finish with a{" "}
                    <b className="bonus">Zoomer Shot</b> worth up to 10 points.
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
                    ? "Zoomer Shot"
                    : game.tier === "easy"
                      ? "Warm-up"
                      : "Tricky"}
                  {game.phase === "guess" &&
                    " · " + game.availablePoints * (double ? 2 : 1) + " pts"}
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
                    <span>{game.zoom}×</span>
                    {seconds !== undefined && (
                      <span
                        role="timer"
                        className={seconds <= 5 ? "urgent" : ""}
                      >
                        <Timer size={18} />
                        {seconds}s
                      </span>
                    )}
                  </div>
                )}
                <div aria-live="polite">
                  {game.phase === "reveal" ? (
                    <>
                      <h3>
                        {game.answer} · +{game.points} pts
                      </h3>
                      {game.timedOut && (
                        <strong className="outcome">Time’s up!</strong>
                      )}
                      {game.doubled && (
                        <strong className="outcome">
                          {game.points
                            ? "Double points!"
                            : "Double missed · Round over"}
                        </strong>
                      )}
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
                        {
                          ["Rotated · B&W", "Color unlocked", "Now upright"][
                            game.misses
                          ]
                        }{" "}
                        · {3 - game.misses}{" "}
                        {game.misses === 2 ? "guess" : "guesses"} left
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          act(double ? "double" : "guess");
                        }}
                      >
                        <input
                          key={game.revision}
                          disabled={expired}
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
                            !guess.trim() ||
                            expired ||
                            busy ||
                            loaded !== game.image
                          }
                        >
                          {double ? "Risk it" : "Guess"}
                        </button>
                      </form>
                      {game.canDouble && (
                        <label className="risk">
                          <input
                            type="checkbox"
                            checked={double}
                            onChange={(e) => setDouble(e.target.checked)}
                            disabled={busy || expired}
                          />
                          <span>
                            Double or nothing · 6 pts
                            <small>
                              Once per player. A miss ends this round.
                            </small>
                          </span>
                        </label>
                      )}
                      <button
                        className="give"
                        disabled={expired || busy || loaded !== game.image}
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
          You have 15 seconds across all three guesses per photo. You score zero
          if time runs out. Start with a rotated black-and-white detail. Each
          miss zooms out. Color returns on your second guess and the photo turns
          upright on your third.
        </p>
        <p>
          Score 3, 2 or 1 point. Once per player, risk double or nothing on a
          first guess before the finale. Earn 6 points or end that round with
          zero.
        </p>
        <p>
          Zoomer Shots start at 16×. Earn 10, 7 or 4 points depending on when
          you solve one. Giving up reveals the answer for zero.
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
