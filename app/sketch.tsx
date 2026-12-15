"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Paintbrush, Eraser, PaintBucket, Undo2, Redo2, Trash2, Slash, Square, Circle, Triangle } from "lucide-react";
import { DrawingTutorial } from "./tutorial";

const WIDTH = 640;
const HEIGHT = 448;
const PAPER_COLOR = "#ffffff";
const COLORS = [
  ["Ink", "#171325"], ["Slate", "#526075"], ["Gray", "#a0a7b3"], ["White", PAPER_COLOR],
  ["Cream", "#f5e9d5"], ["Tan", "#ca9a67"], ["Brown", "#81502f"], ["Maroon", "#801d3c"],
  ["Red", "#d42d36"], ["Coral", "#ff635a"], ["Orange", "#fc752e"], ["Peach", "#ffb48d"],
  ["Yellow", "#f8bc2c"], ["Lime", "#9dcb32"], ["Green", "#28a665"], ["Forest", "#17714d"],
  ["Mint", "#83d9ae"], ["Teal", "#168884"], ["Cyan", "#19bdc8"], ["Sky", "#83c9ff"],
  ["Blue", "#2885ec"], ["Navy", "#25447f"], ["Purple", "#933df0"], ["Pink", "#ec4668"],
] as const;
const SHAPES = [
  [Slash, "line", "Line"],
  [Square, "rectangle", "Rectangle"],
  [Circle, "ellipse", "Circle or oval"],
  [Triangle, "triangle", "Triangle"],
] as const;
type Shape = (typeof SHAPES)[number][1];
type Tool = "brush" | "eraser" | "fill" | Shape;
type Point = readonly [number, number];
type ShapeDraft = { tool: Shape; from: Point; base: ImageData; color: string; size: number; visible: boolean };

function drawShape(context: CanvasRenderingContext2D, draft: ShapeDraft, to: Point) {
  const [fromX, fromY] = draft.from;
  const [toX, toY] = to;
  const width = Math.abs(toX - fromX);
  const height = Math.abs(toY - fromY);
  const x = Math.min(fromX, toX);
  const y = Math.min(fromY, toY);

  context.putImageData(draft.base, 0, 0);
  draft.visible = draft.tool === "line" ? width + height > 0 : width > 0 && height > 0;
  if (!draft.visible) return;

  context.strokeStyle = draft.color;
  context.lineWidth = draft.size;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.beginPath();
  switch (draft.tool) {
    case "line":
      context.moveTo(fromX, fromY);
      context.lineTo(toX, toY);
      break;
    case "rectangle":
      context.rect(x, y, width, height);
      break;
    case "ellipse":
      context.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
      break;
    case "triangle":
      context.moveTo(x + width / 2, y);
      context.lineTo(x + width, y + height);
      context.lineTo(x, y + height);
      break;
  }
  if (draft.tool !== "line") context.closePath();
  context.stroke();
}

function flood(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  const frame = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  const pixels = new Uint32Array(frame.data.buffer);
  const index = y * WIDTH + x;
  const start = pixels[index];
  const rgb = Number.parseInt(color.slice(1), 16);
  const replacement = (0xff000000 | (rgb & 0xff) << 16 | rgb & 0xff00 | rgb >> 16) >>> 0;
  if (start === replacement) return;
  const queue = new Uint32Array(pixels.length);
  let head = 0;
  let tail = 0;
  function add(i: number) {
    if (pixels[i] !== start) return;
    pixels[i] = replacement;
    queue[tail++] = i;
  }
  add(index);
  while (head < tail) {
    const i = queue[head++];
    const column = i % WIDTH;
    if (column > 0) add(i - 1);
    if (column < WIDTH - 1) add(i + 1);
    if (i >= WIDTH) add(i - WIDTH);
    if (i < WIDTH * (HEIGHT - 1)) add(i + WIDTH);
  }
  ctx.putImageData(frame, 0, 0);
}

export default function Sketch({ id, seconds, locked, onSubmit, onPreview }: {
  id: string; seconds: number; locked: boolean; onSubmit: (image: string) => Promise<void>;
  onPreview?: (image: string) => Promise<boolean>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<ImageData[]>([]);
  const future = useRef<ImageData[]>([]);
  const revision = useRef(0);
  const drawing = useRef<number | null>(null);
  const shapeDraft = useRef<ShapeDraft | null>(null);
  const attempted = useRef(false);
  const sending = useRef(false);
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState<string>(COLORS[0][1]);
  const [size, setSize] = useState(7);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const storageKey = "mindstroke-sketch-" + id;
  const ctx = () => canvas.current?.getContext("2d", { willReadFrequently: true });
  function white(context: CanvasRenderingContext2D) {
    context.fillStyle = PAPER_COLOR;
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }

  useEffect(() => {
    const context = ctx();
    if (!context) return;
    white(context);
    let active = true;
    try {
      const previous = sessionStorage.getItem(storageKey);
      if (previous) {
        const image = new Image();
        image.onload = () => {
          if (active && !history.current.length && drawing.current === null) {
            context.drawImage(image, 0, 0);
            revision.current++;
          }
        };
        image.src = previous;
      }
    } catch { /* Storage can be restricted by the browser. */ }
    return () => { active = false; };
  }, [storageKey]);

  useEffect(() => {
    if (!onPreview || locked) return;
    const thumbnail = document.createElement("canvas");
    thumbnail.width = 256;
    thumbnail.height = 180;
    const context = thumbnail.getContext("2d");
    if (!context) return;
    let lastSent = -1;
    let pending = false;

    const timer = window.setInterval(async () => {
      const source = canvas.current;
      const current = revision.current;
      if (!source || pending || current === lastSent || sending.current) return;
      pending = true;
      try {
        context.drawImage(source, 0, 0, thumbnail.width, thumbnail.height);
        if (await onPreview(thumbnail.toDataURL("image/jpeg", 0.58))) lastSent = current;
      } catch {
        // The next tick can retry a thumbnail without affecting the drawing.
      } finally {
        pending = false;
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [locked, onPreview]);

  const remember = useCallback((frame: ImageData, clearRedo = true) => {
    if (history.current.length >= 22) history.current.shift();
    history.current.push(frame);
    setUndoCount(history.current.length);
    if (clearRedo && future.current.length) {
      future.current = [];
      setRedoCount(0);
    }
  }, []);

  const submit = useCallback(async () => {
    if (locked || sending.current || !canvas.current) return;
    const draft = shapeDraft.current;
    if (draft) {
      if (draft.visible) remember(draft.base);
      shapeDraft.current = null;
      drawing.current = null;
    }
    sending.current = true;
    setBusy(true);
    try {
      let image = canvas.current.toDataURL("image/jpeg", 0.78);
      if (image.length > 300000) image = canvas.current.toDataURL("image/jpeg", 0.45);
      await onSubmit(image);
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
    } catch {
      // The room shows the submission error and enables a retry.
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [locked, onSubmit, remember, storageKey]);

  useEffect(() => {
    if (seconds <= 0 && !attempted.current) {
      attempted.current = true;
      void submit();
    }
  }, [seconds, submit]);

  function snapshot(context: CanvasRenderingContext2D) {
    remember(context.getImageData(0, 0, WIDTH, HEIGHT));
  }

  function saveDraft() {
    revision.current++;
    try { if (canvas.current) sessionStorage.setItem(storageKey, canvas.current.toDataURL("image/png")); } catch { /* Storage is optional. */ }
  }

  function coords(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      Math.min(WIDTH - 1, Math.max(0, Math.floor((event.clientX - rect.left) * WIDTH / rect.width))),
      Math.min(HEIGHT - 1, Math.max(0, Math.floor((event.clientY - rect.top) * HEIGHT / rect.height))),
    ] as const;
  }

  const frozen = locked || busy || seconds <= 0;
  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    if (frozen || drawing.current !== null || event.button !== 0) return;
    const context = ctx();
    if (!context) return;
    const [x, y] = coords(event);
    if (tool === "fill") {
      snapshot(context);
      flood(context, x, y, color);
      saveDraft();
      return;
    }
    drawing.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool !== "brush" && tool !== "eraser") {
      shapeDraft.current = { tool, from: [x, y], base: context.getImageData(0, 0, WIDTH, HEIGHT), color, size, visible: false };
      return;
    }
    snapshot(context);
    const width = tool === "eraser" ? size * 2 : size;
    context.strokeStyle = tool === "eraser" ? PAPER_COLOR : color;
    context.lineWidth = width;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + 0.01, y);
    context.stroke();
    revision.current++;
    context.beginPath();
    context.moveTo(x, y);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (frozen || drawing.current !== event.pointerId) return;
    const context = ctx();
    if (!context) return;
    const point = coords(event);
    if (shapeDraft.current) {
      drawShape(context, shapeDraft.current, point);
      revision.current++;
      return;
    }
    const [x, y] = point;
    context.lineTo(x, y);
    context.stroke();
    revision.current++;
    context.beginPath();
    context.moveTo(x, y);
  }

  function end(event: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current !== event.pointerId) return;
    drawing.current = null;
    const draft = shapeDraft.current;
    shapeDraft.current = null;
    if (draft) {
      const context = ctx();
      if (event.type !== "pointerup") {
        context?.putImageData(draft.base, 0, 0);
        revision.current++;
        return;
      }
      if (!frozen && context) drawShape(context, draft, coords(event));
      if (!draft.visible) return;
      remember(draft.base);
    }
    saveDraft();
  }

  function undo() {
    const context = ctx();
    const previous = history.current.pop();
    if (!context || !previous) return;
    future.current.push(context.getImageData(0, 0, WIDTH, HEIGHT));
    setRedoCount(future.current.length);
    context.putImageData(previous, 0, 0);
    setUndoCount(history.current.length);
    saveDraft();
  }

  function redo() {
    const context = ctx();
    const next = future.current.pop();
    if (!context || !next) return;
    remember(context.getImageData(0, 0, WIDTH, HEIGHT), false);
    setRedoCount(future.current.length);
    context.putImageData(next, 0, 0);
    saveDraft();
  }

  return <>
    <DrawingTutorial />
    <div className="sketch">
      <div className="toolbar">
        <div className="toolgroup">
          {([[Paintbrush, "brush", "Brush"], [Eraser, "eraser", "Eraser"], [PaintBucket, "fill", "Paint bucket"]] as const).map(([Icon, key, label]) =>
            <button type="button" title={label} aria-label={label} aria-pressed={tool === key} disabled={frozen} key={key}
              className={tool === key ? "selected icon-button" : "icon-button"} onClick={() => setTool(key)}><Icon size={19} /></button>)}
        </div>
        <div className="toolgroup shape-tools" role="group" aria-label="Shape tools">
          {SHAPES.map(([Icon, key, label]) =>
            <button type="button" title={label} aria-label={label} aria-pressed={tool === key} disabled={frozen} key={key}
              className={tool === key ? "selected icon-button" : "icon-button"} onClick={() => setTool(key)}><Icon size={19} /></button>)}
        </div>
        <label className="brush-size">Size <input aria-label="Brush size" type="range" min="2" max="30" value={size} disabled={frozen}
          onChange={event => setSize(Number(event.target.value))} /></label>
        <div className="toolgroup">
          <button type="button" className="icon-button" disabled={frozen || !undoCount} title="Undo" aria-label="Undo" onClick={undo}><Undo2 size={19} /></button>
          <button type="button" className="icon-button" disabled={frozen || !redoCount} title="Redo" aria-label="Redo" onClick={redo}><Redo2 size={19} /></button>
          <button type="button" className="icon-button" title="Clear canvas" aria-label="Clear canvas" disabled={frozen} onClick={() => {
            const context = ctx();
            if (context) { snapshot(context); white(context); saveDraft(); }
          }}><Trash2 size={18} /></button>
        </div>
        <div className="palette" role="group" aria-label="Color palette">
          {COLORS.map(([label, value]) => <button type="button" key={label} aria-label={label} aria-pressed={color === value} title={label}
            className={color === value ? "swatch picked" : "swatch"} style={{ background: value }}
            disabled={frozen} onClick={() => { setColor(value); if (tool === "eraser") setTool("brush"); }} />)}
        </div>
      </div>
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} className={frozen ? "artboard frozen" : "artboard"}
        aria-label="Your private drawing canvas" onPointerDown={start} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
      <div className="canvas-footer">
        <span>{locked ? "Drawing received. Waiting for the room." : seconds <= 0 ? "Time’s up"
          : onPreview ? "Players sitting out can watch your tiebreaker sketch live." : "Only you can see your canvas until the reveal."}</span>
        <button className="primary" type="button" onClick={() => void submit()} disabled={locked || busy}>{locked ? "Submitted" : busy ? "Submitting…" : "Submit drawing"}</button>
      </div>
    </div>
  </>;
}
