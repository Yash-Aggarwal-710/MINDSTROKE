import { BOT_DIFFICULTIES, DEFAULT_BOT_DIFFICULTY, rankResults, ROUND_DRAW_SECONDS, TIEBREAKER_DRAW_SECONDS,
  type BotDifficulty, type GameView, type Pair, type Player, type Result, type RoundSketch, type LiveSketch } from "../lib/game";
import { labelForWord, WORDS } from "../lib/words";
import { judge } from "./judge";
import { botDrawing, BOT_WORDS } from "./bot/sketches";

export type RoomEnv = { DB: D1Database };
type Member = Player & { token?: string };
type RoundRecord = Omit<RoundSketch, "word"> & { prompts: Record<string, string> };
type Room = {
  host: string; players: Member[]; phase: GameView["phase"]; rounds: number; botDifficulty?: BotDifficulty;
  number: number; tie: number; pairs: Pair[]; roundId?: string; deadline: number; drawSeconds?: number;
  used: string[]; results: Result[]; sketchHistory?: RoundRecord[]; winner?: string; error?: string; lease?: number;
};
type StoredRoom = { code: string; version: number; state: string };
type Action = { action?: string; code?: string; name?: string; token?: string; rounds?: number; round?: string; image?: string; player?: string; difficulty?: string };
type Drawing = { player: string; image: string };
const GRACE = 3500;
const MAX_IMAGE = 300000;
const MAX_LIVE_IMAGE = 40000;
const JPEG_DATA = /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/;
const BOT_NAMES = ["Pixel", "Doodle", "Inky", "Dot", "Scribble", "Nib", "Pencil", "Crayon"];
const CODE_LENGTH = 6;
const VALID_CODE = /^[A-Z2-9]{6}$/;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => json({ error }, status);

function shuffle<T>(values: readonly T[]) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function nextRound(room: Room, contenders?: string[]) {
  const hasBots = room.players.some(player => player.bot && (!contenders || contenders.includes(player.id)));
  const bank = hasBots ? BOT_WORDS : WORDS;
  const words = shuffle(bank.filter(word => !room.used.includes(word)));
  // Very long tiebreaker streaks can exhaust the bank. Keep the new word distinct from the last.
  if (!words.length) words.push(...shuffle(bank.filter(word => word !== room.pairs[0]?.word)));
  let pairs: Pair[];
  if (contenders) {
    pairs = contenders.map(id => ({ players: [id], word: words[0] }));
  } else {
    const players = shuffle(room.players.map(player => player.id));
    const previous = new Map(room.pairs.flatMap(pair => [
      [pair.players[0], pair.players[1]], [pair.players[1], pair.players[0]],
    ] as [string, string][]));
    // Two previously paired players can be separated by swapping with the next pair.
    for (let i = 0; i < players.length; i += 2) {
      if (previous.get(players[i]) !== players[i + 1]) continue;
      const swap = (i + 2) % players.length;
      [players[i + 1], players[swap]] = [players[swap], players[i + 1]];
    }
    pairs = Array.from({ length: players.length / 2 }, (_, i) => ({
      players: players.slice(i * 2, i * 2 + 2), word: words[i],
    }));
  }
  const drawSeconds = contenders ? TIEBREAKER_DRAW_SECONDS : ROUND_DRAW_SECONDS;
  return {
    ...room, phase: "draw", roundId: crypto.randomUUID(),
    deadline: Date.now() + drawSeconds * 1000, drawSeconds,
    number: room.number + (contenders ? 0 : 1), tie: contenders ? room.tie + 1 : 0,
    pairs, used: [...new Set([...room.used, ...pairs.map(pair => pair.word)])],
    results: [], winner: undefined, lease: undefined, error: undefined,
  } satisfies Room;
}

function lobby(host: string, players: Member[], rounds = 5, botDifficulty = DEFAULT_BOT_DIFFICULTY): Room {
  return {
    host, players: players.map(player => ({ ...player, points: 0 })), rounds, botDifficulty,
    phase: "lobby", number: 0, tie: 0, deadline: 0, pairs: [], used: [], results: [], sketchHistory: [],
  };
}

function loadRoom(db: D1Database, code: string) {
  return db.prepare("SELECT code, version, state FROM rooms WHERE code = ?").bind(code).first<StoredRoom>();
}

async function saveRoom(db: D1Database, row: StoredRoom, room: Room) {
  const result = await db.prepare("UPDATE rooms SET version = version + 1, state = ?, updated = ? WHERE code = ? AND version = ?")
    .bind(JSON.stringify(room), Date.now(), row.code, row.version).run();
  return result.meta.changes === 1;
}

function winnerSketches(room: Room): RoundSketch[] {
  if (room.phase !== "winner" || !room.winner) return [];
  const winner = room.winner;
  if (room.sketchHistory) {
    return room.sketchHistory.flatMap(({ prompts, ...round }) => {
      const word = prompts[winner];
      return word ? [{ ...round, word }] : [];
    });
  }
  // Earlier builds preserved the current round's prompt but had no match history.
  const word = room.pairs.find(pair => pair.players.includes(winner))?.word;
  return room.roundId && word ? [{ roundId: room.roundId, number: room.number, tie: room.tie, word }] : [];
}

function canSpectate(room: Room, player: string) {
  return room.phase === "draw" && room.tie > 0 && !room.pairs.some(pair => pair.players.includes(player));
}

function view(row: Pick<StoredRoom, "code" | "version">, room: Room, me: Member, submitted: string[]) {
  const visible = room.phase === "reveal" || room.phase === "winner";
  const word = room.pairs.find(pair => pair.players.includes(me.id))?.word;
  return json({
    code: row.code, version: row.version, phase: room.phase, host: room.host, me: me.id,
    players: room.players.map(({ id, name, points, bot }) => ({ id, name, points, bot })),
    rounds: room.rounds, botDifficulty: room.botDifficulty ?? DEFAULT_BOT_DIFFICULTY, number: room.number, tie: room.tie, roundId: room.roundId,
    deadline: room.deadline, now: Date.now(), submitted,
    // Rounds started before this update still use their original duration.
    drawSeconds: room.drawSeconds ?? (room.tie ? 45 : 90),
    word,
    shareLiveSketch: Boolean(word && room.players.some(player => !player.bot && canSpectate(room, player.id))),
    active: room.pairs.reduce((count, pair) => count + pair.players.length, 0),
    results: visible ? room.results : [],
    winner: room.winner, winnerSketches: room.phase === "winner" ? winnerSketches(room) : undefined, error: room.error,
  } satisfies GameView);
}

function botDrawings(room: Room, roundId: string): Drawing[] {
  const words = new Map(room.pairs.flatMap(pair => pair.players.map(player => [player, pair.word] as const)));
  const participants = new Map<string, number>();
  const difficulty = room.botDifficulty ?? DEFAULT_BOT_DIFFICULTY;
  return room.players.flatMap(player => {
    const word = words.get(player.id);
    if (!player.bot || !word) return [];
    const participant = participants.get(word) ?? 0;
    participants.set(word, participant + 1);
    return [{ player: player.id, image: botDrawing(word, roundId, participant, difficulty) }];
  });
}

async function submitBotDrawings(db: D1Database, row: StoredRoom, room: Room, roundId: string) {
  const statements = botDrawings(room, roundId).map(({ player, image }) => db.prepare(`
    INSERT OR IGNORE INTO drawings (room, round, player, image)
    SELECT code, ?, ?, ? FROM rooms WHERE code = ? AND version = ?
  `).bind(roundId, player, image, row.code, row.version));
  if (statements.length) await db.batch(statements);
}

async function runJudging(env: RoomEnv, row: StoredRoom, room: Room) {
  try {
    const roundId = room.roundId;
    if (!roundId) return;
    if (room.players.some(player => player.bot)) await submitBotDrawings(env.DB, row, room, roundId);
    const { results } = await env.DB.prepare("SELECT player, image FROM drawings WHERE room = ? AND round = ?")
      .bind(row.code, roundId).all<Drawing>();
    const images = new Map(results.map(drawing => [drawing.player, drawing.image]));
    const marks = room.pairs.map(pair => {
      const drawings = pair.players.map(id => images.get(id));
      const scores = judge(pair.word, drawings);
      const percent = room.tie ? scores.accuracyA : (2 * scores.similarity + scores.accuracyA + scores.accuracyB) / 4;
      return { ...pair, ...scores, percent };
    });
    const resultsRanked = rankResults(marks, Boolean(room.tie));
    const points = new Map(resultsRanked.flatMap(result => result.players.map(id => [id, result.points] as const)));
    const prompts = Object.fromEntries(room.pairs.flatMap(pair => pair.players
      .filter(player => images.has(player))
      .map(player => [player, pair.word] as const)));
    const archive = { roundId, number: room.number, tie: room.tie, prompts };
    await saveRoom(env.DB, row, {
      ...room, phase: "reveal", results: resultsRanked, lease: undefined,
      sketchHistory: [...(room.sketchHistory ?? []), archive],
      players: room.players.map(player => ({ ...player, points: player.points + (points.get(player.id) ?? 0) })),
    });
  } catch (error) {
    console.error("Vision scoring error", error instanceof Error ? error.message : "Unknown error");
    const oldPrompt = room.pairs.some(pair => !labelForWord(pair.word));
    await saveRoom(env.DB, row, {
      ...room, lease: undefined, error: oldPrompt
        ? "This round started before the scoring update. Restart the match to get a new drawing prompt."
        : "Vision scoring failed. The host can retry using the saved drawings.",
    });
  }
}

async function getState(env: RoomEnv, ctx: ExecutionContext, row: StoredRoom, room: Room, me: Member) {
  const submitted: string[] = room.roundId
    ? (await env.DB.prepare("SELECT player FROM drawings WHERE room = ? AND round = ?")
      .bind(row.code, room.roundId).all<{ player: string }>()).results.map(value => value.player)
    : [];
  const active = new Set(room.pairs.flatMap(pair => pair.players));
  const humansReady = room.players.every(player => player.bot || !active.has(player.id) || submitted.includes(player.id));
  const ready = room.phase === "draw" && (Date.now() >= room.deadline + GRACE || humansReady);
  const expired = room.phase === "judging" && room.lease !== undefined && Date.now() >= room.lease;
  if (!ready && !expired) return view(row, room, me, submitted);
  const judging: Room = { ...room, phase: "judging", lease: Date.now() + 90000, error: undefined };
  if (await saveRoom(env.DB, row, judging)) {
    ctx.waitUntil(runJudging(env, { ...row, version: row.version + 1 }, judging));
    if (room.tie && room.roundId) {
      ctx.waitUntil(env.DB.prepare("DELETE FROM live_sketches WHERE room = ? AND round = ?")
        .bind(row.code, room.roundId).run());
    }
    return view({ ...row, version: row.version + 1 }, judging, me, submitted);
  }
  const latest = await loadRoom(env.DB, row.code);
  if (!latest) return fail("Room no longer exists.", 404);
  const current = JSON.parse(latest.state) as Room;
  return view(latest, current, me, current.roundId === room.roundId ? submitted : []);
}

function newMember(name: string): Member {
  return { id: crypto.randomUUID(), token: crypto.randomUUID(), name, points: 0 };
}

function responseForMember(code: string, member: Member) {
  return json({ code, token: member.token });
}

export async function handleRoom(request: Request, env: RoomEnv, ctx: ExecutionContext) {
  if (request.method !== "POST") return fail("Use POST for room requests.", 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return fail("Open MINDSTROKE to access rooms.", 403);
  let input: Action;
  try {
    if (Number(request.headers.get("Content-Length")) > MAX_IMAGE + 2048) return fail("Drawing is too large.", 413);
    const data = await request.text();
    if (data.length > MAX_IMAGE + 2048) return fail("Drawing is too large.", 413);
    input = JSON.parse(data);
    if (!input || typeof input !== "object" || Array.isArray(input)) return fail("Invalid room request.");
  } catch {
    return fail("Invalid room request.");
  }
  const code = typeof input.code === "string" ? input.code.toUpperCase() : "";
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (["create", "join"].includes(input.action ?? "") && (!name || name.length > 22)) {
    return fail("Enter a display name of 1–22 characters.");
  }

  if (input.action === "create") {
    const member = newMember(name);
    const state = lobby(member.id, [member]);
    const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
    const roomCode = Array.from(bytes, byte => CODE_CHARS[byte % CODE_CHARS.length]).join("");
    const result = await env.DB.prepare("INSERT OR IGNORE INTO rooms (code, state, updated) VALUES (?, ?, ?)")
      .bind(roomCode, JSON.stringify(state), Date.now()).run();
    if (!result.meta.changes) return fail("Room code collision. Create another room.", 409);
    ctx.waitUntil(env.DB.prepare("DELETE FROM rooms WHERE code IN (SELECT code FROM rooms WHERE updated < ? LIMIT 10)")
      .bind(Date.now() - 86400000).run());
    return responseForMember(roomCode, member);
  }

  if (!VALID_CODE.test(code)) return fail("Enter a six-character room code.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await loadRoom(env.DB, code);
    if (!row) return fail("Room not found. Check the code and try again.", 404);
    const room = JSON.parse(row.state) as Room;
    const me = input.token ? room.players.find(player => !player.bot && player.token === input.token) : undefined;
    if (input.action === "join") {
      if (me) return responseForMember(code, me);
      if (room.phase !== "lobby") return fail("This match is already in progress.", 409);
      if (room.players.length >= 8) return fail("This room is full.", 409);
      if (room.players.some(player => player.name.toLowerCase() === name.toLowerCase())) return fail("That name is already in use.");
      const member = newMember(name);
      if (await saveRoom(env.DB, row, { ...room, host: room.host || member.id, players: [...room.players, member] })) return responseForMember(code, member);
      continue;
    }
    if (!me) return fail("Join this room first.", 401);
    if (input.action === "state") return getState(env, ctx, row, room, me);
    if (input.action === "spectate") {
      if (!room.roundId || input.round !== room.roundId || !canSpectate(room, me.id)) {
        return fail("Live sketches are available to tiebreaker spectators.", 403);
      }
      const { results } = await env.DB.prepare("SELECT player, image FROM live_sketches WHERE room = ? AND round = ?")
        .bind(code, room.roundId).all<Drawing>();
      const images = new Map([...results, ...botDrawings(room, room.roundId)].map(item => [item.player, item.image]));
      const sketches: LiveSketch[] = room.pairs.flatMap(pair => pair.players.map(player => ({
        player, word: pair.word, image: images.get(player) ?? null,
      })));
      return json({ sketches });
    }
    if (input.action === "liveSketch") {
      if (room.phase !== "draw" || !room.tie || !room.roundId || input.round !== room.roundId
        || !room.pairs.some(pair => pair.players.includes(me.id))) {
        return fail("There is no active tiebreaker sketch for you.", 403);
      }
      if (typeof input.image !== "string" || input.image.length > MAX_LIVE_IMAGE || !JPEG_DATA.test(input.image)) {
        return fail("Send a valid preview image.");
      }
      const now = Date.now();
      if (now >= room.deadline) return json({ saved: false });
      const result = await env.DB.prepare(`
        INSERT INTO live_sketches (room, round, player, image, updated)
        SELECT code, ?, ?, ?, ? FROM rooms
        WHERE code = ? AND version = ?
          AND NOT EXISTS (SELECT 1 FROM drawings WHERE room = ? AND round = ? AND player = ?)
        ON CONFLICT (room, round, player) DO UPDATE SET image = excluded.image, updated = excluded.updated
        WHERE live_sketches.updated <= excluded.updated - 1200
      `).bind(room.roundId, me.id, input.image, now, code, row.version, code, room.roundId, me.id).run();
      return json({ saved: result.meta.changes > 0 });
    }
    if (input.action === "image") {
      const player = input.name;
      const round = input.round;
      if (!player || !round) return fail("Drawing unavailable.", 404);

      const currentRound = (room.phase === "reveal" || room.phase === "winner") && round === room.roundId
        && room.results.some(result => result.players.includes(player));
      const archivedWinner = player === room.winner && winnerSketches(room).some(sketch => sketch.roundId === round);
      const spectatorDrawing = canSpectate(room, me.id) && round === room.roundId
        && room.pairs.some(pair => pair.players.includes(player));
      if (!currentRound && !archivedWinner && !spectatorDrawing) return fail("Drawing unavailable.", 404);
      const drawing = await env.DB.prepare("SELECT image FROM drawings WHERE room = ? AND round = ? AND player = ?")
        .bind(code, round, player).first<{ image: string }>();
      return json({ image: drawing?.image ?? null });
    }
    if (input.action === "submit") {
      if (input.round !== room.roundId) return fail("That drawing round has ended.", 409);
      const existing = await env.DB.prepare("SELECT 1 FROM drawings WHERE room = ? AND round = ? AND player = ?")
        .bind(code, room.roundId, me.id).first();
      if (existing) return json({ saved: true });
      if (room.phase !== "draw" || !room.pairs.some(pair => pair.players.includes(me.id))) return fail("There is no active drawing for you.", 409);
      if (typeof input.image !== "string" || input.image.length > MAX_IMAGE
        || !JPEG_DATA.test(input.image)) return fail("Submit a valid JPEG drawing.");
      const result = await env.DB.prepare(`
        INSERT OR IGNORE INTO drawings (room, round, player, image)
        SELECT code, ?, ?, ? FROM rooms
        WHERE code = ? AND json_extract(state, '$.roundId') = ?
          AND json_extract(state, '$.phase') = 'draw'
          AND json_extract(state, '$.deadline') + ? >= ?
      `).bind(room.roundId, me.id, input.image, code, room.roundId, GRACE, Date.now()).run();
      if (result.meta.changes) return json({ saved: true });
      const saved = await env.DB.prepare("SELECT 1 FROM drawings WHERE room = ? AND round = ? AND player = ?")
        .bind(code, room.roundId, me.id).first();
      return saved ? json({ saved: true }) : fail("The drawing deadline has passed.", 409);
    }
    if (input.action === "leave") {
      if (room.phase !== "lobby") return fail("You can leave from the lobby.", 409);
      const players = room.players.filter(player => player.id !== me.id);
      const nextHost = room.host === me.id ? players.find(player => !player.bot)?.id ?? "" : room.host;
      if (await saveRoom(env.DB, row, lobby(nextHost, nextHost ? players : [], room.rounds, room.botDifficulty))) return json({ left: true });
      continue;
    }
    if (room.host !== me.id) return fail("Only the host can use this control.", 403);

    let next: Room;
    if (input.action === "addBot" && room.phase === "lobby") {
      if (room.players.length >= 8) return fail("This room is full.", 409);
      const names = new Set(room.players.map(player => player.name.toLowerCase()));
      const botName = BOT_NAMES.find(candidate => !names.has(candidate.toLowerCase()))!;
      const bot: Member = { id: crypto.randomUUID(), name: botName, points: 0, bot: true };
      next = { ...room, players: [...room.players, bot] };
    } else if (input.action === "removeBot" && room.phase === "lobby") {
      if (!room.players.some(player => player.bot && player.id === input.player)) return fail("That bot is no longer in the room.", 404);
      next = { ...room, players: room.players.filter(player => player.id !== input.player) };
    } else if (input.action === "botDifficulty" && room.phase === "lobby") {
      const difficulty = BOT_DIFFICULTIES.find(level => level === input.difficulty);
      if (!difficulty) return fail("Choose Easy, Normal, or Hard.");
      next = { ...room, botDifficulty: difficulty };
    } else if (input.action === "settings" && room.phase === "lobby" && [3, 5, 7].includes(input.rounds ?? 0)) {
      next = { ...room, rounds: input.rounds! };
    } else if (input.action === "start" && room.phase === "lobby") {
      if (![4, 6, 8].includes(room.players.length)) return fail("You need exactly 4, 6 or 8 players.");
      next = nextRound(room);
    } else if (input.action === "retry" && room.phase === "judging" && room.error) {
      next = { ...room, error: undefined, lease: Date.now() + 90000 };
    } else if (input.action === "next" && room.phase === "reveal") {
      if (room.tie) {
        const tied = room.results.filter(result => result.rank === 1).flatMap(result => result.players);
        next = tied.length > 1 ? nextRound(room, tied) : { ...room, phase: "winner", winner: tied[0] };
      } else if (room.number < room.rounds) {
        next = nextRound(room);
      } else {
        const top = Math.max(...room.players.map(player => player.points));
        const tied = room.players.filter(player => player.points === top).map(player => player.id);
        next = tied.length > 1 ? nextRound(room, tied) : { ...room, phase: "winner", winner: tied[0] };
      }
    } else if (input.action === "restart" && (room.phase === "winner" || (room.phase === "judging" && room.error))) {
      next = lobby(room.host, room.players, room.rounds, room.botDifficulty);
    } else {
      return fail("That action is unavailable right now.", 409);
    }
    if (await saveRoom(env.DB, row, next)) {
      if (input.action === "retry") ctx.waitUntil(runJudging(env, { ...row, version: row.version + 1 }, next));
      return view({ ...row, version: row.version + 1 }, next, me, []);
    }
  }
  return fail("The room is busy. Try again.", 409);
}
