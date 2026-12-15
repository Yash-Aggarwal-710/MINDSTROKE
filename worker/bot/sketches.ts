import type { BotDifficulty } from "../../lib/game";
import { WORDS } from "../../lib/words";
import samples from "./sketches.json";
import variantOrder from "./variant-order.json";

const sketches: Readonly<Record<string, readonly string[]>> = samples;
// Variant indices from lowest to highest prompt accuracy as measured by judge().
const rankedVariants: Readonly<Record<string, readonly number[]>> = variantOrder;
const preference: Record<BotDifficulty, readonly number[]> = {
  easy: [0, 1, 2, 3, 4, 5, 6, 7],
  normal: [4, 3, 5, 2, 6, 1, 7, 0],
  hard: [7, 6, 5, 4, 3, 2, 1, 0],
};

export const BOT_WORDS = WORDS.filter(word => Object.hasOwn(sketches, word));

export function botDrawing(word: string, roundId: string, participant: number, difficulty: BotDifficulty): string {
  const variants = sketches[word];
  const ranks = rankedVariants[word];
  if (!variants || !ranks) throw new Error("No ranked bot sketch is available for this word.");
  // Swap the two preferred sketches in alternating random rounds. If more than two
  // bots draw the same word in a tiebreaker, give each the next distinct sketch.
  const position = participant < 2 ? participant ^ (Number.parseInt(roundId.slice(0, 8), 16) & 1) : participant;
  const variant = ranks[preference[difficulty][position]];
  return "data:image/jpeg;base64," + variants[variant];
}
