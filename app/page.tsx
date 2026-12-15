"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Bot, Check, Clock3, Copy, Crown, EyeOff, Link2, Paintbrush, RotateCcw, Sparkles, Trophy, Users, X, Zap } from "lucide-react";
import { BOT_DIFFICULTIES, DEFAULT_BOT_DIFFICULTY, ROUND_DRAW_SECONDS, type GameView, type LiveSketch, type Result } from "../lib/game";
import Sketch from "./sketch";
import { MatchTutorial } from "./tutorial";

type Session = { code: string; token: string };
const SESSION = "mindstroke-session";
const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";
const pct = (number: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(number);
async function api<T>(data: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/room", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !result) throw new Error(result?.error ?? "The room connection dropped. Try again.");
  return result as T;
}

function Wordmark() {
  return <div className="brand"><span className="brand-mark"><Activity size={22} strokeWidth={2.8} /></span><span>MIND<span>STROKE</span></span></div>;
}

function GalleryArt() {
  return <div className="gallery-art" aria-hidden="true">
    <div className="gallery-screen">
      <div className="paper paper-one">
        <div className="sample-line"><i /><span>YOUR CANVAS</span></div>
        <svg viewBox="0 0 240 185" className="doodle">
          <path d="M52 119c-4-28 15-53 50-61 33-8 71 9 82 34 7 13 3 26-7 39l-105 1c-14-1-22-5-20-13Z" fill="#FFC857" stroke="#172B4D" strokeWidth="5" />
          <path d="M111 66c-19 6-37 27-36 59m58-62c18 7 37 25 39 58M53 126c24 4 88 6 133 0l19 15c-29 9-130 7-164-1Z" fill="#FF5733" stroke="#172B4D" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M111 141c8 18 20 23 31 19 8-3 6-12 5-18" fill="none" stroke="#172B4D" strokeWidth="5" strokeLinecap="round" />
          <path d="M35 62l12 9m153-17l-8 14M78 38l5 14" stroke="#FF5733" strokeWidth="5" strokeLinecap="round" />
        </svg>
      </div>
      <div className="paper paper-two">
        <div className="sample-line"><i /><span>PARTNER CANVAS</span></div>
        <svg viewBox="0 0 240 185" className="doodle">
          <path d="M48 116c5-37 41-67 71-67 37 0 69 31 73 67L48 116Z" fill="#FF5733" stroke="#172B4D" strokeWidth="5" strokeLinejoin="round" />
          <path d="M120 52c-20 19-31 41-34 63m38-63c21 23 29 44 30 63m-33 2v34c0 15 18 20 24 4" fill="none" stroke="#172B4D" strokeWidth="5" strokeLinecap="round" />
          <path d="M47 117c11-12 28-12 39 0 11-12 22-12 35 0 11-12 22-12 33 0 13-12 28-12 38 0" fill="none" stroke="#172B4D" strokeWidth="5" strokeLinecap="round" />
          <path d="M53 45l-6 10m-13 20l-5 9m172-39l-6 11m15 16l-6 11" stroke="#FFC857" strokeWidth="5" strokeLinecap="round" />
        </svg>
      </div>
      <div className="match-chip"><span className="match-icon"><Sparkles size={19} /></span><div><strong>92%</strong><small> Example match</small></div></div>
    </div>
    <div className="cabinet-deck"><i className="cabinet-joystick" /><i className="cabinet-grille" /><i className="cabinet-buttons" /></div>
  </div>;
}

function Leaderboard({ game }: { game: GameView }) {
  const players = [...game.players].sort((a, b) => b.points - a.points);
  return <section className="panel leaderboard"><div className="section-title"><Trophy size={19} /> <h2>Leaderboard</h2></div>
    <ol>{players.map((player, index) => <li key={player.id}>
      <span className="rank-number">{players.findIndex(other => other.points === player.points) + 1}</span>
      <span className={"avatar avatar-" + (index % 4)}>{player.name.slice(0, 1).toUpperCase()}</span>
      <span className="player-name">{player.name}{player.id === game.me && <small> you</small>}{player.bot && <span className="bot-tag">Bot</span>}</span>
      <strong>{player.points} <small>pts</small></strong>
    </li>)}</ol>
  </section>;
}

function RevealedDrawing({ id, name, session, round, caption }: {
  id: string; name: string; session: Session; round: string; caption?: string;
}) {
  const [image, setImage] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void api<{ image: string | null }>({ action: "image", ...session, round, name: id }).then(data => {
      if (active) setImage(data.image);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id, round, session, attempt]);
  return <figure>{image ? <img src={image} alt={name + "’s drawing" + (caption ? " · " + caption : "")} /> : <div className="empty-art">
    {failed ? <button className="secondary" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry drawing</button>
      : image === null ? "No drawing submitted" : "Loading drawing…"}
  </div>}<figcaption>{caption ?? name}</figcaption></figure>;
}

function TiebreakerGallery({ game, session, round }: { game: GameView; session: Session; round: string }) {
  const [sketches, setSketches] = useState<LiveSketch[]>([]);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function poll() {
      try {
        const next = await api<{ sketches: LiveSketch[] }>({ action: "spectate", ...session, round });
        if (active) setSketches(next.sketches);
      } catch {
        // Keep the latest thumbnails while reconnecting.
      }
      if (active) timer = window.setTimeout(poll, 1800);
    }
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [session, round]);

  return <section aria-label="Live tiebreaker drawings">
    {sketches.length ? <div className="comparison">{sketches.map(sketch => {
      const player = game.players.find(member => member.id === sketch.player);
      const name = player?.name ?? "Player";
      const caption = name + " · " + sketch.word;
      if (game.submitted.includes(sketch.player)) {
        return <RevealedDrawing key={sketch.player} id={sketch.player} name={name}
          session={session} round={round} caption={caption} />;
      }
      return <figure key={sketch.player}>
        {sketch.image ? <img src={sketch.image} alt={name + " drawing " + sketch.word} />
          : <div className="empty-art">Waiting for the first stroke…</div>}
        <figcaption>{caption}{player?.bot && <span className="bot-tag">Bot</span>}</figcaption>
      </figure>;
    })}</div> : <p className="notice">Connecting to the tiebreaker drawings…</p>}
  </section>;
}

function ResultCard({ result, game, session }: { result: Result; game: GameView; session: Session }) {
  const name = (id: string) => game.players.find(player => player.id === id)?.name ?? "Player";
  return <article className="panel result">
    <div className="result-head"><div><div className="eyebrow">Rank {result.rank}{!game.tie && " · +" + result.points + " pts each"}</div>
      <h2>{result.word}</h2></div><strong className="result-number">{pct(result.percent)}%</strong></div>
    <div className={"comparison" + (game.tie ? " solo" : "")}>{result.players.map(id =>
      <RevealedDrawing key={id} id={id} name={name(id)} session={session} round={game.roundId!} />)}</div>
    <div className="metrics">
      {!game.tie && <Metric label="Similarity" raw={result.similarity} weight={2} />}
      <Metric label={game.tie ? "Drawing accuracy" : name(result.players[0]) + " accuracy"} raw={result.accuracyA} weight={game.tie ? 4 : 1} />
      {!game.tie && <Metric label={name(result.players[1]) + " accuracy"} raw={result.accuracyB} weight={1} />}
    </div>
    <p className="feedback"><Sparkles size={17} /> <span>{result.feedback}</span></p>
  </article>;
}

function Metric({ label, raw, weight }: { label: string; raw: number; weight: number }) {
  return <div className="metric"><div><span>{label}{weight < 4 && <small> · {weight * 25}% weight</small>}</span><strong>{raw}%</strong></div>
    <div className="metric-track"><span style={{ width: raw + "%" }} /></div>
    {weight < 4 && <small>{pct(raw * weight / 4)} / {weight * 25} toward total</small>}</div>;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [seconds, setSeconds] = useState(ROUND_DRAW_SECONDS);
  const [localReceipt, setLocalReceipt] = useState("");
  const clock = useRef(0);
  const busyRef = useRef(false);
  const stateUpdate = useRef({ version: -1, time: 0 });

  useEffect(() => {
    const invite = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
    let stored: Session | null = null;
    try { stored = JSON.parse(sessionStorage.getItem(SESSION) ?? "null"); } catch { /* Session starts fresh. */ }
    if (invite) { setMode("join"); setCode(invite); }
    if (stored?.token && (!invite || invite === stored.code)) setSession(stored);
  }, []);

  const apply = useCallback((next: GameView, elapsed: number) => {
    if (next.version < stateUpdate.current.version ||
      (next.version === stateUpdate.current.version && next.now < stateUpdate.current.time)) return;
    stateUpdate.current = { version: next.version, time: next.now };
    clock.current = next.now + elapsed / 2 - Date.now();
    setSeconds(Math.max(0, Math.ceil((next.deadline - Date.now() - clock.current) / 1000)));
    setGame(next);
  }, []);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    let timeout: number;
    async function poll() {
      const started = Date.now();
      try {
        const next = await api<GameView>({ action: "state", ...session });
        if (alive) { apply(next, Date.now() - started); setOffline(false); }
      } catch (err) {
        if (alive && ["Join this room first.", "Room not found. Check the code and try again."].includes(errorText(err))) {
          setSession(null);
          setGame(null);
          setError(errorText(err));
          try { sessionStorage.removeItem(SESSION); } catch { /* Storage is optional. */ }
          return;
        }
        if (alive) setOffline(true);
      }
      if (alive) timeout = window.setTimeout(poll, document.hidden ? 1800 : 850);
    }
    void poll();
    return () => { alive = false; window.clearTimeout(timeout); };
  }, [session, apply]);

  useEffect(() => {
    if (game?.phase !== "draw") return;
    const update = () => setSeconds(Math.max(0, Math.ceil((game.deadline - Date.now() - clock.current) / 1000)));
    const timer = window.setInterval(update, 125);
    return () => clearInterval(timer);
  }, [game?.phase, game?.deadline]);

  async function enter(event: React.FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await api<Session>({ action: mode, name, code });
      try { sessionStorage.setItem(SESSION, JSON.stringify(next)); } catch { /* Storage is optional. */ }
      stateUpdate.current = { version: -1, time: 0 };
      setSession(next);
      setGame(null);
      history.replaceState(null, "", "?room=" + next.code);
    } catch (err) {
      setError(errorText(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function action(name: string, extra: Record<string, unknown> = {}) {
    if (!session || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const started = Date.now();
    try {
      const next = await api<GameView>({ action: name, ...session, ...extra });
      if (name === "leave") {
        try { sessionStorage.removeItem(SESSION); } catch { /* Storage is optional. */ }
        setGame(null);
        setSession(null);
        history.replaceState(null, "", "/");
      } else apply(next, Date.now() - started);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); busyRef.current = false; }
  }

  const submit = useCallback(async (image: string) => {
    if (!session || !game?.roundId) return;
    setError("");
    try {
      await api({ action: "submit", ...session, round: game.roundId, image });
      setLocalReceipt(game.roundId);
    } catch (err) { setError(errorText(err)); throw err; }
  }, [session, game?.roundId]);

  const shareLiveSketch = useCallback(async (image: string) => {
    if (!session || !game?.roundId) return false;
    const result = await api<{ saved: boolean }>({ action: "liveSketch", ...session, round: game.roundId, image });
    return result.saved;
  }, [session, game?.roundId]);

  async function copyInvite() {
    if (!game) return;
    try {
      await navigator.clipboard.writeText(new URL("?room=" + game.code, location.href).href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { setError("Copy the room code shown above to invite friends."); }
  }

  const host = game?.host === game?.me;
  const highest = Math.max(0, ...(game?.players.map(player => player.points) ?? []));
  const needsTie = game && (game.tie
    ? game.results.filter(result => result.rank === 1).length > 1
    : game.players.filter(player => player.points === highest).length > 1);
  const nextLabel = game && (game.tie ? needsTie ? "Next tiebreaker" : "Reveal winner"
    : game.number < game.rounds ? "Next round" : needsTie ? "Start tiebreaker" : "Reveal winner");
  const winner = game?.players.find(player => player.id === game.winner);

  return <main className="shell">
    <header className="topbar"><Wordmark /><span className="top-tag">{game ? <><Users size={16} /> Room {game.code}</> : "Think Alike. Draw Alike."}</span></header>

    {!session && <>
      <section className="hero">
        <div className="hero-main">
          <div className="eyebrow hero-kicker"><Zap size={15} /> Multiplayer drawing game</div>
          <h1>Think alike.<br /><em>Draw alike.</em></h1>
          <p>Two minds. Two canvases. One word. Draw in secret and find out how closely you and your partner think.</p>
          <div className="hero-facts"><span><Users size={17} /> 4, 6 or 8 players</span><span><Clock3 size={17} /> {ROUND_DRAW_SECONDS / 60} min per sketch</span></div>
        </div>
        <GalleryArt />
      </section>
      <div className="entry-grid">
        <section className="panel entry">
          <div className="tabs" aria-label="Room action">
            <button className={mode === "create" ? "on" : ""} aria-pressed={mode === "create"} onClick={() => { setMode("create"); setError(""); }}>Create room</button>
            <button className={mode === "join" ? "on" : ""} aria-pressed={mode === "join"} onClick={() => { setMode("join"); setError(""); }}>Join room</button>
          </div>
          <form onSubmit={enter}>
            <label>Display name<input placeholder="Your nickname" required maxLength={22} value={name} onChange={event => setName(event.target.value)} autoComplete="nickname" /></label>
            {mode === "join" && <label>Room code<input placeholder="ABC234" required minLength={6} maxLength={6} autoCapitalize="characters"
              value={code} onChange={event => setCode(event.target.value.toUpperCase())} /></label>}
            {error && <p className="notice warning" role="alert">{error}</p>}
            <button className="primary full" disabled={busy}><Users size={18} />{busy ? "Connecting…" : mode === "create" ? "Create a room" : "Join the room"}</button>
          </form>
        </section>
        <section className="panel how">
          <h2>How to play</h2>
          <div><span className="how-icon orange"><EyeOff size={21} /></span><p><strong>Draw in secret</strong><small>Partners get the same word and sketch on separate canvases.</small></p></div>
          <div><span className="how-icon cream"><Sparkles size={21} /></span><p><strong>Compare your sketches</strong><small>Vision AI scores visual similarity and each drawing’s accuracy.</small></p></div>
          <div><span className="how-icon gold"><Trophy size={21} /></span><p><strong>Climb the leaderboard</strong><small>Partners reshuffle each round. The highest individual score wins.</small></p></div>
          <MatchTutorial />
        </section>
      </div>
    </>}

    {session && !game && <section className="panel center"><div className="spinner" /><h1>Connecting to room</h1>
      <p>{offline ? "Connection interrupted. Reconnecting…" : "Getting the room ready…"}</p></section>}

    {session && game && <>
      {(error || offline) && <p className="notice warning" role="alert">{error || "Connection interrupted. Reconnecting…"}</p>}
      {game.phase === "lobby" && <div className="play-layout">
        <section className="panel lobby">
          <div className="eyebrow">Game lobby</div><h1>Get the room together.</h1>
          <div className="invite">
            <div><span className="label">ROOM CODE</span><strong>{game.code}</strong></div>
            <button className="secondary" onClick={() => void copyInvite()}>{copied ? <Check size={17} /> : <Copy size={17} />}{copied ? "Copied" : "Copy invite"}</button>
          </div>
          <div className="section-title"><h2>Players</h2><span>{game.players.length} / 8</span></div>
          <div className="roster">{game.players.map((player, index) => <div key={player.id}>
            <span className={"avatar avatar-" + (index % 4)}>{player.name.slice(0, 1).toUpperCase()}</span>
            <span>{player.name}{player.id === game.me && <small> you</small>}{player.bot && <span className="bot-tag">Bot</span>}</span>
            {player.id === game.host && <Crown size={17} aria-label="Host" />}
            {host && player.bot && <button className="icon-button remove-bot" type="button" disabled={busy}
              aria-label={"Remove bot " + player.name} title={"Remove bot " + player.name}
              onClick={() => void action("removeBot", { player: player.id })}><X size={16} /></button>}
          </div>)}</div>
          {host && <div className="bot-controls">
            <button className="secondary" type="button" disabled={busy || game.players.length === 8} onClick={() => void action("addBot")}>
              <Bot size={18} /> Add bot
            </button>
            <span className="muted">Fill empty seats or play solo with three bots.</span>
          </div>}
          {game.players.some(player => player.bot) && <div className="bot-level">
            <span className="label" id="bot-difficulty-label">Bot difficulty</span>
            <div className="segmented" role="group" aria-labelledby="bot-difficulty-label">
              {BOT_DIFFICULTIES.map(level => {
                const selected = (game.botDifficulty ?? DEFAULT_BOT_DIFFICULTY) === level;
                return <button key={level} type="button" className={selected ? "on" : ""}
                  aria-pressed={selected} disabled={!host || busy}
                  onClick={() => void action("botDifficulty", { difficulty: level })}>{level}</button>;
              })}
            </div>
          </div>}
          <div className="lobby-controls">
            <div><span className="label">ROUNDS</span><div className="segmented">{[3, 5, 7].map(rounds =>
              <button key={rounds} className={game.rounds === rounds ? "on" : ""} aria-pressed={game.rounds === rounds}
                disabled={!host || busy} onClick={() => void action("settings", { rounds })}>{rounds}</button>)}</div></div>
            <button className="primary" disabled={busy || !host || ![4, 6, 8].includes(game.players.length)} onClick={() => void action("start")}>
              <Paintbrush size={17} /> Start match</button>
          </div>
          <p className="muted">{host ? "Start with exactly 4, 6 or 8 players." : "Waiting for the host to start the match."}</p>
          <MatchTutorial />
          <button className="text-button" disabled={busy} onClick={() => void action("leave")}>Leave room</button>
        </section>
        <Leaderboard game={game} />
      </div>}

      {game.phase === "draw" && <div className="play-layout">
        <section className="panel studio">
          <div className="studio-header"><div><div className="eyebrow">{game.tie ? "Tiebreaker " + game.tie : "Round " + game.number + " of " + game.rounds}</div>
            <h1>{game.word ?? "Watching the tiebreaker"}</h1></div>
            <span className={"timer" + (seconds <= 10 ? " urgent" : "")}><Clock3 size={18} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
          </div>
          <div className="timer-track"><span style={{ width: Math.min(100, (seconds / game.drawSeconds) * 100) + "%" }} /></div>
          {game.word ? <Sketch key={game.roundId} id={game.roundId!} seconds={seconds}
            locked={game.submitted.includes(game.me) || localReceipt === game.roundId} onSubmit={submit}
            onPreview={game.shareLiveSketch ? shareLiveSketch : undefined} />
            : game.tie > 0 && game.roundId && <TiebreakerGallery key={game.roundId} game={game} session={session} round={game.roundId} />}
          <div className="draw-count" aria-live="polite"><span className="status-dot" /> {game.submitted.length} of {game.active} drawings received</div>
        </section>
        <Leaderboard game={game} />
      </div>}

      {game.phase === "judging" && <div className="play-layout">
        <section className="panel center">
          {game.error ? <span className="big-icon"><Sparkles size={32} /></span> : <div className="spinner" />}
          <h1>{game.error ? "Scoring paused" : "Comparing sketches…"}</h1>
          <p>{game.error || (game.tie ? "Vision AI is checking each drawing against the secret word." : "Vision AI is checking each pair’s similarity and drawing accuracy.")}</p>
          {game.error && host && <div className="center-actions">
            <button className="primary" disabled={busy} onClick={() => void action("retry")}>Retry scoring</button>
            <button className="secondary" disabled={busy} onClick={() => void action("restart")}><RotateCcw size={17} /> Restart match</button>
          </div>}
        </section>
        <Leaderboard game={game} />
      </div>}

      {game.phase === "reveal" && <div className="play-layout">
        <section className="results"><div className="panel reveal-bar"><div><div className="eyebrow">{game.tie ? "Tiebreaker " + game.tie : "Round " + game.number + " of " + game.rounds}</div>
          <h1>{game.tie ? "Tiebreaker results" : "Round rankings"}</h1></div>
          {host ? <button className="primary" disabled={busy} onClick={() => void action("next")}>{nextLabel}</button>
            : <span className="muted">Waiting for the host</span>}</div>
          {game.results.map(result => <ResultCard key={game.roundId + result.players[0]} result={result} game={game} session={session} />)}
        </section>
        <Leaderboard game={game} />
      </div>}

      {game.phase === "winner" && <div className="play-layout">
        <div className="results">
          <section className="panel center winner">
            <span className="big-icon"><Trophy size={46} /></span>
            <div className="eyebrow">MINDSTROKE champion</div><h1>{winner?.name} wins!</h1>
            <p>{winner?.points} points{game.tie ? " · Won the accuracy tiebreaker" : ""}</p>
            {host ? <button className="primary" disabled={busy} onClick={() => void action("restart")}><RotateCcw size={17} /> Play again</button>
              : <p className="muted">Waiting for the host to restart</p>}
          </section>
          {winner && <section className="panel winner-gallery" aria-labelledby="winner-gallery-title">
            <h2 id="winner-gallery-title">Winner’s drawings</h2>
            {game.winnerSketches?.length ? <div className="comparison">{game.winnerSketches.map(sketch => {
              const caption = (sketch.tie ? "Tiebreaker " + sketch.tie : "Round " + sketch.number) + " · " + sketch.word;
              return <RevealedDrawing key={sketch.roundId} id={winner.id} name={winner.name}
                session={session} round={sketch.roundId} caption={caption} />;
            })}</div> : <p className="muted">No drawings were submitted by the winner.</p>}
          </section>}
        </div>
        <Leaderboard game={game} />
      </div>}
    </>}
    <footer><span>MINDSTROKE</span><span><Link2 size={15} /> Play together from separate devices</span></footer>
  </main>;
}
