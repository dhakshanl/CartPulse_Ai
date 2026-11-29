// The intro is a big 2D "world" of scenes. Scrolling moves a camera across it: it rests on each
// scene, then zooms out, flies (diagonally, up, down, left or right) to the next one and zooms
// back in. Units: x in vw, y in vh, so the world is 400vw × 300vh at any screen size.

export type SceneId = "hero" | "problem" | "personas" | "places" | "pitch" | "purchase" | "trust" | "overview";

export type ScenePos = { id: SceneId; label: string; cx: number; cy: number; scale: number };

export const WORLD = { w: 400, h: 300 };

// A zig-zag tour: ↘ ↗ ↘ ↙ ← ↖, then pull back to see the whole journey.
export const SCENES: ScenePos[] = [
  { id: "hero", label: "Welcome", cx: 50, cy: 50, scale: 1 },
  { id: "problem", label: "The problem", cx: 150, cy: 150, scale: 1 },
  { id: "personas", label: "1 · Who buys", cx: 250, cy: 50, scale: 1 },
  { id: "places", label: "2 · Where", cx: 350, cy: 150, scale: 1 },
  { id: "pitch", label: "3 · What to say", cx: 250, cy: 250, scale: 1 },
  { id: "purchase", label: "4 · Sell", cx: 150, cy: 250, scale: 1 },
  { id: "trust", label: "Trust", cx: 50, cy: 150, scale: 1 },
  { id: "overview", label: "Start", cx: WORLD.w / 2, cy: WORLD.h / 2, scale: 0.235 },
];

/** Share of each gap between scenes that the camera stays still, on each side of a scene. */
export const HOLD = 0.3;
/** How far the camera zooms out while flying between two scenes. */
export const TRAVEL_SCALE = 0.48;

export function sceneTime(i: number, n = SCENES.length): number {
  return i / (n - 1);
}

/** Half-width (in scroll progress) of the still "hold" around a scene. */
export function holdHalf(n = SCENES.length): number {
  return HOLD / (n - 1);
}

/** Scroll progress (0..1) → camera x, y, scale keyframes. Inputs are strictly increasing. */
export function cameraKeyframes(scenes: ScenePos[] = SCENES) {
  const n = scenes.length;
  const h = holdHalf(n);
  const input: number[] = [];
  const x: number[] = [];
  const y: number[] = [];
  const s: number[] = [];
  const push = (t: number, cx: number, cy: number, scale: number) => {
    input.push(t);
    x.push(-cx);
    y.push(-cy);
    s.push(scale);
  };
  scenes.forEach((sc, i) => {
    const t = sceneTime(i, n);
    const start = Math.max(0, t - h);
    const end = Math.min(1, t + h);
    push(start, sc.cx, sc.cy, sc.scale);
    if (end > start) push(end, sc.cx, sc.cy, sc.scale);
    const next = scenes[i + 1];
    if (next) {
      // Mid-flight: halfway between the two scenes, zoomed out.
      const mid = (t + sceneTime(i + 1, n)) / 2;
      const travel = next.scale < 1 ? next.scale : Math.min(TRAVEL_SCALE, sc.scale, next.scale);
      if (next.scale >= 1) push(mid, (sc.cx + next.cx) / 2, (sc.cy + next.cy) / 2, travel);
    }
  });
  return { input, x, y, s };
}

/** How "in view" scene i is: 0 far away, 1 while the camera rests on it. */
export function focusRange(i: number, n = SCENES.length): { input: number[]; output: number[] } {
  const t = sceneTime(i, n);
  const h = holdHalf(n);
  const gap = 1 / (n - 1);
  return { input: [t - gap * 0.62, t - h, t + h, t + gap * 0.62], output: [0, 1, 1, 0] };
}

/** Progress (0..1) through the still part of scene i: drives zooms inside snapshots. */
export function localRange(i: number, n = SCENES.length): [number, number] {
  const t = sceneTime(i, n);
  const h = holdHalf(n);
  return [t - h, t + h];
}

/** Half-size of the area a scene's content covers; the journey line stays outside it. */
export const SCENE_HALF = { x: 44, y: 40 };
const SEG_PAD = 3;

export type JourneySegment = {
  /** Box in world units (vw, vh) that holds this piece of line. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** S-curve in the box's own coordinates. */
  d: string;
  /** Scroll progress over which this piece draws itself. */
  start: number;
  end: number;
};

/**
 * The journey line as small pieces, one per gap between neighbouring scenes, from the edge of
 * one scene's area to the next. Small pieces keep scrolling smooth: only the piece being drawn
 * is repainted, and the line never crosses text.
 */
export function journeySegments(scenes: ScenePos[] = SCENES): JourneySegment[] {
  const n = scenes.length;
  const h = holdHalf(n);
  const out: JourneySegment[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = scenes[i];
    const b = scenes[i + 1];
    if (b.id === "overview") continue;
    const sx = Math.sign(b.cx - a.cx);
    const sy = Math.sign(b.cy - a.cy);
    const ax = a.cx + sx * SCENE_HALF.x;
    const ay = a.cy + sy * SCENE_HALF.y;
    const bx = b.cx - sx * SCENE_HALF.x;
    const by = b.cy - sy * SCENE_HALF.y;
    const x = Math.min(ax, bx) - SEG_PAD;
    const y = Math.min(ay, by) - SEG_PAD;
    const w = Math.abs(bx - ax) + SEG_PAD * 2;
    const hh = Math.abs(by - ay) + SEG_PAD * 2;
    const [x1, y1, x2, y2] = [ax - x, ay - y, bx - x, by - y];
    const mx = (x1 + x2) / 2;
    out.push({
      x,
      y,
      w,
      h: hh,
      d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`,
      start: sceneTime(i, n) + h,
      end: sceneTime(i + 1, n) - h,
    });
  }
  return out;
}

/** Smooth S-curve through scene centres, in world units (for the journey line). */
export function journeyPath(scenes: ScenePos[] = SCENES.filter((s) => s.id !== "overview")): string {
  return scenes
    .map((sc, i) => {
      if (i === 0) return `M${sc.cx} ${sc.cy}`;
      const prev = scenes[i - 1];
      const mx = (prev.cx + sc.cx) / 2;
      return `C${mx} ${prev.cy} ${mx} ${sc.cy} ${sc.cx} ${sc.cy}`;
    })
    .join(" ");
}
