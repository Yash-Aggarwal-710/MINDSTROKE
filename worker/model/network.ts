import { LABELS } from "./labels";
import { SCALES, WEIGHTS } from "./parameters";

const CHANNELS = [1, 16, 16, 32, 32, 64, 64];
const DENSE = [576, 512, LABELS.length];
type Layer = { kernel: Float32Array; bias: Float32Array };
let layers: Layer[] | undefined;

function loadLayers(): Layer[] {
  if (layers) return layers;
  const binary = atob(WEIGHTS);
  let offset = 0;
  let tensor = 0;
  function unpack(size: number) {
    const scale = SCALES[tensor++];
    const values = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const unsigned = binary.charCodeAt(offset) | (binary.charCodeAt(offset + 1) << 8);
      values[i] = ((unsigned << 16) >> 16) * scale;
      offset += 2;
    }
    return values;
  }
  layers = [...CHANNELS.slice(1).map((width, index) => ({
    kernel: unpack(9 * CHANNELS[index] * width), bias: unpack(width),
  })), ...DENSE.slice(1).map((width, index) => ({
    kernel: unpack(DENSE[index] * width), bias: unpack(width),
  }))];
  return layers;
}

function conv(input: Float32Array, size: number, channels: number, layer: Layer) {
  const { bias, kernel } = layer;
  const filters = bias.length;
  const stride = size + 2;
  const pad = new Float32Array(stride * stride * channels);
  for (let y = 0; y < size; y++) {
    pad.set(input.subarray(y * size * channels, (y + 1) * size * channels), ((y + 1) * stride + 1) * channels);
  }
  const out = new Float32Array(size * size * filters);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const output = (y * size + x) * filters;
    out.set(bias, output);
    for (let ky = 0; ky < 3; ky++) {
      const inputRow = ((y + ky) * stride + x) * channels;
      const weightRow = ky * 3 * channels * filters;
      for (let c = 0; c < 3 * channels; c++) {
        const active = pad[inputRow + c];
        if (active === 0) continue;
        const weight = weightRow + c * filters;
        for (let f = 0; f < filters; f++) out[output + f] += active * kernel[weight + f];
      }
    }
    for (let f = 0; f < filters; f++) out[output + f] = Math.max(0, out[output + f]);
  }
  return out;
}

function pool(input: Float32Array, size: number, channels: number) {
  const half = Math.floor(size / 2);
  const out = new Float32Array(half * half * channels);
  for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
    const a = (2 * y * size + 2 * x) * channels;
    const b = a + size * channels;
    const o = (y * half + x) * channels;
    for (let c = 0; c < channels; c++) out[o + c] = Math.max(input[a + c], input[a + channels + c], input[b + c], input[b + channels + c]);
  }
  return out;
}

function dense(input: Float32Array, { bias, kernel }: Layer) {
  const out = bias.slice();
  for (let i = 0; i < input.length; i++) {
    const base = i * out.length;
    for (let o = 0; o < out.length; o++) out[o] += input[i] * kernel[base + o];
  }
  return out;
}

export function classify(pixels: Float32Array) {
  const model = loadLayers();
  let activations = pixels;
  let size = 28;
  for (let i = 0; i < 6; i++) {
    activations = conv(activations, size, CHANNELS[i], model[i]);
    if (i % 2 === 1) {
      activations = pool(activations, size, CHANNELS[i + 1]);
      size = Math.floor(size / 2);
    }
  }
  const embedding = dense(activations, model[6]).map(Math.tanh);
  const logits = dense(embedding, model[7]);
  const max = Math.max(...logits);
  const scores = logits.map(value => Math.exp(value - max));
  const denominator = scores.reduce((sum, value) => sum + value, 0);
  return { embedding, probabilities: scores.map(value => value / denominator) };
}
