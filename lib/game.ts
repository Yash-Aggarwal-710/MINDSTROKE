export const BOT_DIFFICULTIES = ["easy", "normal", "hard"] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];
export const DEFAULT_BOT_DIFFICULTY: BotDifficulty = "normal";

export type Player = { id: string; name: string; points: number; bot?: boolean };
export type Pair = { players: string[]; word: string };
export type Result = Pair & {
  accuracyA: number;
  accuracyB: number;
  similarity: number;
  feedback: string;
  percent: number;
  rank: number;
  points: number;
};
export type RoundSketch = {
  roundId: string;
  number: number;
  tie: number;
  word: string;
};
export type LiveSketch = { player: string; word: string; image: string | null };

export type GameView = {
  code: string;
  version: number;
  phase: "lobby" | "draw" | "judging" | "reveal" | "winner";
  host: string;
  players: Player[];
  rounds: number;
  botDifficulty: BotDifficulty;
  number: number;
  tie: number;
  roundId?: string;
  deadline: number;
  drawSeconds: number;
  now: number;
  me: string;
  word?: string;
  shareLiveSketch?: boolean;
  active: number;
  submitted: string[];
  results: Result[];
  winner?: string;
  winnerSketches?: RoundSketch[];
  error?: string;
};

export const ROUND_DRAW_SECONDS = 5 * 60;
export const TIEBREAKER_DRAW_SECONDS = 2 * 60;

export const AWARDS = [100, 75, 50, 25];

export function rankResults(results: Omit<Result, "rank" | "points">[], tie: boolean): Result[] {
  const sorted = [...results].sort((a, b) => b.percent - a.percent);
  let rank = 1;
  return sorted.map((result, index) => {
    if (index > 0 && result.percent < sorted[index - 1].percent) rank = index + 1;
    return { ...result, rank, points: tie ? 0 : AWARDS[rank - 1] };
  });
}
