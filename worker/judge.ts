import jpeg from "jpeg-js";
import { labelForWord } from "../lib/words";
import { LABELS } from "./model/labels";
import { classify } from "./model/network";

const GRID = 28;
const LABEL_INDEX = new Map(LABELS.map((label, i) => [label, i]));
type Sketch = ReturnType<typeof classify> & { pixels: Float32Array };

function sketchPixels(image: string) {
  const pixels = new Float32Array(GRID * GRID);
  const comma = image.indexOf(",");
  const binary = atob(image.slice(comma + 1));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const { data, width, height } = jpeg.decode(bytes, {
    useTArray: true, formatAsRGBA: false, tolerantDecoding: false,
    maxResolutionInMP: 0.35, maxMemoryUsageInMB: 12,
  });

  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  let inkCount = 0;
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = y * width + x;
    const i = p * 3;
    // Take the darkest channel so bright colors still count as ink.
    const darkness = 255 - Math.min(data[i], data[i + 1], data[i + 2]);
    if (darkness < 42) continue;
    ink[p] = Math.min(255, darkness * 1.5);
    inkCount++;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (inkCount < 24 || right - left < 3 || bottom - top < 3) return null;

  const scale = 24 / Math.max(right - left + 1, bottom - top + 1);
  const xOffset = (GRID - 1 - (right - left) * scale) / 2;
  const yOffset = (GRID - 1 - (bottom - top) * scale) / 2;
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const value = ink[y * width + x];
    if (!value) continue;
    const dx = (x - left) * scale + xOffset;
    const dy = (y - top) * scale + yOffset;
    const column = Math.floor(dx);
    const row = Math.floor(dy);
    const fracX = dx - column;
    const fracY = dy - row;
    const i = row * GRID + column;
    const mass = value * scale * scale / 255;
    pixels[i] += mass * (1 - fracX) * (1 - fracY);
    pixels[i + 1] += mass * fracX * (1 - fracY);
    pixels[i + GRID] += mass * (1 - fracX) * fracY;
    pixels[i + GRID + 1] += mass * fracX * fracY;
  }
  return pixels.map(value => Math.min(1, value * 1.5));
}

function recognize(image?: string): Sketch | null {
  if (!image) return null;
  let pixels: Float32Array | null;
  try {
    pixels = sketchPixels(image);
  } catch {
    return null;
  }
  return pixels ? { pixels, ...classify(pixels) } : null;
}

function percent(score: number) {
  return Math.round(100 * Math.max(0, Math.min(1, score)));
}

function accuracy(sketch: Sketch | null, index: number) {
  if (!sketch) return 0;
  const probability = sketch.probabilities[index];
  return percent(Math.pow(probability, 0.55));
}

function cosine(a: Float32Array, b: Float32Array) {
  let dot = 0;
  let energyA = 0;
  let energyB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    energyA += a[i] * a[i];
    energyB += b[i] * b[i];
  }
  return energyA && energyB ? dot / Math.sqrt(energyA * energyB) : 0;
}

function bestLabel(sketch: Sketch) {
  const results = sketch.probabilities;
  const index = results.indexOf(Math.max(...results));
  return LABELS[index].replaceAll("_", " ");
}

export function judge(word: string, drawings: (string | undefined)[]) {
  const index = LABEL_INDEX.get(labelForWord(word));
  if (index === undefined) throw new Error("This prompt predates the new scoring model. Restart the match to get a supported word.");
  const first = recognize(drawings[0]);
  const second = recognize(drawings[1]);
  const pair = drawings.length === 2;
  const resemblance = first && second
    ? percent(0.8 * Math.max(0, cosine(first.embedding, second.embedding)) + 0.2 * cosine(first.pixels, second.pixels))
    : 0;
  const accuracyA = accuracy(first, index);
  const accuracyB = accuracy(second, index);
  let feedback = "No visible sketch was detected.";
  if (first && second) {
    feedback = `The model saw ${bestLabel(first)} and ${bestLabel(second)}. ${resemblance >= 65 ? "The sketches have closely matching features." : "The sketches differ in shape or layout."}`;
  } else if (first || second) {
    const sketch = first ?? second!;
    feedback = pair
      ? `One canvas had visible ink. The model’s closest match was ${bestLabel(sketch)}.`
      : `The model’s closest match was ${bestLabel(sketch)}.`;
  }
  return { similarity: resemblance, accuracyA, accuracyB, feedback };
}
