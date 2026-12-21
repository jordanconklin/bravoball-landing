// Where a key moment's camera looks: a port of the app's PitchView.framing,
// PitchGeometry (its fit search) and StoryViews (story_layout.dart,
// pitch_painter.dart). It works in pixels of the drawing's box like the app,
// so the same rules hold at every size:
// - the play fits below a 30 px band along the top (the replay button);
// - the players stay out from under the replay button and pause tag on the
//   question, or the whole step-caption strip when there are step captions;
// - on the reveal of a new moment (camera.pagerClear, default true) they stay
//   out from under the step pager in the bottom-right corner;
// - no player is left half cut off by an edge.
// The drawing slides a few pixels, then steps back a little at a time, until
// all of that holds. The result is a ViewBox for the SVG (pitchArt's screen
// coordinates: x = across the pitch, y = 105 - along it).
import type { ViewBox } from "./pitchArt";
import type { P, StoryModel } from "./story";

const PITCH_LENGTH = 105;
const PITCH_WIDTH = 68;
/** Space round the pitch for the goals, in metres (PitchGeometry.margin). */
const MARGIN = 3;
const WHOLE_ACROSS = PITCH_WIDTH + 2 * MARGIN;
const WHOLE_ALONG = PITCH_LENGTH + 2 * MARGIN;

/** Pixels kept along the pitch's top (StoryViews.topInset). */
export const TOP_INSET = 30;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The replay button and the PAUSED tag beside it on the question. */
export const QUESTION_HUD: Rect = { left: 0, top: 0, right: 140, bottom: 42 };
/** With step captions, the whole strip along the top. */
export const CAPTION_STRIP: Rect = {
  left: 0,
  top: 0,
  right: 100000,
  bottom: 42,
};
const NO_RECT: Rect = { left: 0, top: 0, right: 0, bottom: 0 };

/** The step pager (StoryLayout.stepPillSize), drawn PILL_INSET px in from the bottom-right. */
export const PILL_BUTTON = 32;
export const PILL_DOT = 14;
export const PILL_INSET = 6;
export function stepPillSize(steps: number): { w: number; h: number } {
  return { w: 2 * PILL_BUTTON + steps * PILL_DOT + 8, h: PILL_BUTTON };
}

/** What the camera must frame (PitchView). focus is [along, across] in metres. */
export interface CamView {
  focus: P;
  across: number;
  along: number;
  topInset: number;
  clear: P[];
  clearRect: Rect;
  corner: { w: number; h: number };
  keep: P[];
}

const clampTo = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), hi);

/** PitchView.framing: [points] with [pad] metres round them, never closer than min. */
export function framing(
  points: P[],
  opts: {
    authored: boolean;
    clear?: P[];
    clearRect?: Rect;
    corner?: { w: number; h: number };
    keep?: P[];
  },
): CamView {
  // An authored camera may come closer (a 1 v 1, the box).
  const pad = opts.authored ? 3 : 9;
  const minAcross = opts.authored ? 12 : 35;
  const minAlong = opts.authored ? 12 : 53;
  const base = {
    topInset: TOP_INSET,
    clear: opts.clear ?? [],
    clearRect: opts.clearRect ?? NO_RECT,
    corner: opts.corner ?? { w: 0, h: 0 },
    keep: opts.keep ?? [],
  };
  if (!points.length)
    return {
      ...base,
      focus: [PITCH_LENGTH / 2, PITCH_WIDTH / 2],
      across: WHOLE_ACROSS,
      along: WHOLE_ALONG,
    };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    ...base,
    focus: [(minX + maxX) / 2, (minY + maxY) / 2],
    across: clampTo(maxY - minY + 2 * pad, minAcross, WHOLE_ACROSS),
    along: clampTo(maxX - minX + 2 * pad, minAlong, WHOLE_ALONG),
  };
}

/** PitchGeometry: the view laid out in a box of width x height pixels. */
export class Geometry {
  readonly scale: number;
  readonly inset: number;
  readonly focus: P;

  constructor(
    readonly width: number,
    readonly height: number,
    view: CamView,
    inset: number,
    readonly shift: number,
    zoom = 1,
    readonly shiftX = 0,
  ) {
    this.inset = Math.min(inset, height * 0.3);
    // Metres stay square: one scale for both axes, the largest that keeps the
    // whole area of play in view.
    this.scale =
      zoom *
      Math.min(
        width / view.across,
        Math.max(1, height - this.inset) / view.along,
      );
    const halfAcross = width / 2 / this.scale;
    const fit = (v: number, lo: number, hi: number, half: number) =>
      hi - lo <= 2 * half ? (lo + hi) / 2 : clampTo(v, lo + half, hi - half);
    // Along the pitch the focus sits in the middle of the box below the
    // inset, so more shows above it than below.
    const below = (height - this.inset) / 2 / this.scale;
    const above = below + this.inset / this.scale;
    const lo = -MARGIN;
    const hi = PITCH_LENGTH + MARGIN;
    const x =
      hi - lo <= above + below
        ? (lo + hi) / 2 - (above - below) / 2
        : clampTo(view.focus[0], lo + below, hi - above);
    this.focus = [
      x,
      fit(view.focus[1], -MARGIN, PITCH_WIDTH + MARGIN, halfAcross),
    ];
    // toScreen is linear: screen = (ox + y * scale, oy - x * scale).
    this.ox = width / 2 + shiftX - this.focus[1] * this.scale;
    this.oy =
      this.inset +
      (height - this.inset) / 2 +
      shift +
      this.focus[0] * this.scale;
  }

  readonly ox: number;
  readonly oy: number;

  /** Pixels from the box's top-left. The goal attacked (x = 105) is the top. */
  toScreen(p: P): [number, number] {
    return [this.ox + p[1] * this.scale, this.oy - p[0] * this.scale];
  }

  /** Marker size in pixels for [m] metres (grows with the square root of the scale). */
  ui(m: number): number {
    return m * Math.sqrt(this.scale * 4);
  }

  /** How many [keep] points are half cut off by an edge (neither well inside nor wholly outside). */
  cut(keep: P[]): number {
    const r = Math.max(5, this.ui(1.55)) + 1;
    const w = this.width;
    const h = this.height;
    let n = 0;
    for (const p of keep) {
      const [sx, sy] = this.toScreen(p);
      const inX = sx > -r && sx < w + r;
      const inY = sy > -r && sy < h + r;
      if (!inX || !inY) continue;
      if (sx < r || sx > w - r || sy < r || sy > h - r) n++;
    }
    return n;
  }

  /** How many [clear] points sit under the step pager's corner box. */
  inCorner(view: CamView): number {
    const c = view.corner;
    if (c.w <= 0 || c.h <= 0 || !view.clear.length) return 0;
    const r = Math.max(5, this.ui(1.55)) + 2;
    const left = this.width - c.w - PILL_INSET - r;
    const top = this.height - c.h - PILL_INSET - r;
    const right = this.width - PILL_INSET + r;
    const bottom = this.height - PILL_INSET + r;
    return view.clear.filter((p) => {
      const [sx, sy] = this.toScreen(p);
      return sx >= left && sx < right && sy >= top && sy < bottom;
    }).length;
  }

  /** The SVG viewBox (pitchArt screen metres) this layout shows. */
  viewBox(): ViewBox {
    const w = this.width / this.scale;
    const h = this.height / this.scale;
    return {
      x: this.focus[1] - (this.width / 2 + this.shiftX) / this.scale,
      y:
        PITCH_LENGTH -
        this.focus[0] -
        (this.inset + (this.height - this.inset) / 2 + this.shift) / this.scale,
      w,
      h,
    };
  }
}

/** Slides tried to clear an edge, (down, right) in pixels, smallest first. */
const NUDGES: [number, number][] = (() => {
  const steps = [0, 3, -3, 6, -6, 9, -9, 12, -12, 18, -18, 26, -26];
  const all: [number, number][] = [];
  for (const y of steps) for (const x of steps) all.push([y, x]);
  return all.sort(
    (a, b) =>
      Math.abs(a[0]) + Math.abs(a[1]) - (Math.abs(b[0]) + Math.abs(b[1])),
  );
})();

/** Points as one flat array (x along, y across, ...), so the search allocates nothing per point. */
function flat(points: P[]): Float64Array {
  const a = new Float64Array(points.length * 2);
  points.forEach((p, i) => {
    a[2 * i] = p[0];
    a[2 * i + 1] = p[1];
  });
  return a;
}

/**
 * PitchGeometry's search: slide down to clear the HUD, at the closest zoom
 * (stepping back a little at a time) at which no kept player is half cut off
 * and none is under the step pager, with a little more inset if sliding
 * alone loses a player. Same order and result as the app's; the counts stop
 * early only where that can't change which layout wins.
 */
export function solve(width: number, height: number, view: CamView): Geometry {
  const w = view.clear.length ? 1 : 0;
  const base = new Geometry(width, height, view, view.topInset, 0);
  if (w <= 0 && !view.keep.length) return base;
  const r = Math.max(5, base.ui(1.55)) + 2;
  const hud = view.clearRect;
  const clear = flat(view.clear);
  const keep = flat(view.keep);
  const hudL = hud.left - r;
  const hudR = hud.right + r;
  const hudB = hud.bottom + r;

  // How far the drawing must slide down so no point is under the HUD.
  const needed = (g: Geometry) => {
    if (w <= 0) return 0;
    let d = 0;
    const { ox, oy, scale } = g;
    for (let i = 0; i < clear.length; i += 2) {
      const sx = ox + clear[i + 1] * scale;
      if (sx < hudL || sx > hudR) continue;
      const sy = oy - clear[i] * scale;
      if (sy < -r || sy > hudB) continue;
      if (hudB - sy > d) d = hudB - sy;
    }
    return d;
  };
  // Geometry.cut * 10 + Geometry.inCorner, stopping once it reaches [bound].
  const badness = (g: Geometry, bound: number) => {
    const { ox, oy, scale } = g;
    const rc = Math.max(5, g.ui(1.55)) + 1;
    let n = 0;
    for (let i = 0; i < keep.length; i += 2) {
      const sx = ox + keep[i + 1] * scale;
      const sy = oy - keep[i] * scale;
      if (!(sx > -rc && sx < width + rc) || !(sy > -rc && sy < height + rc))
        continue;
      if (sx < rc || sx > width - rc || sy < rc || sy > height - rc) {
        n += 10;
        if (n >= bound) return n;
      }
    }
    const c = view.corner;
    if (c.w > 0 && c.h > 0) {
      const rr = Math.max(5, g.ui(1.55)) + 2;
      const left = width - c.w - PILL_INSET - rr;
      const top = height - c.h - PILL_INSET - rr;
      const right = width - PILL_INSET + rr;
      const bottom = height - PILL_INSET + rr;
      for (let i = 0; i < clear.length; i += 2) {
        const sx = ox + clear[i + 1] * scale;
        const sy = oy - clear[i] * scale;
        if (sx >= left && sx < right && sy >= top && sy < bottom) {
          n += 1;
          if (n >= bound) return n;
        }
      }
    }
    return n;
  };
  // The clear points shown at first; none may be slid off the bottom.
  const seen: number[] = [];
  for (let i = 0; i < clear.length; i += 2) {
    const sx = base.ox + clear[i + 1] * base.scale;
    const sy = base.oy - clear[i] * base.scale;
    if (sx >= 0 && sx <= width && sy >= 0 && sy <= height) seen.push(clear[i]);
  }
  const lost = (g: Geometry) => {
    for (const x of seen) if (g.oy - x * g.scale > height + r) return true;
    return false;
  };
  const make = (extra: number, zoom: number, nudge = 0, side = 0) => {
    let shift = nudge;
    let g = new Geometry(
      width,
      height,
      view,
      view.topInset + extra * w,
      nudge,
      zoom,
      side,
    );
    for (let i = 0; i < 4; i++) {
      const d = needed(g);
      if (d <= 0.5) break;
      shift += d;
      g = new Geometry(
        width,
        height,
        view,
        view.topInset + extra * w,
        nudge + (shift - nudge) * w,
        zoom,
        side,
      );
    }
    return g;
  };

  let fallback: Geometry | null = null;
  let fewest = Infinity;
  const searchZooms = (kFrom: number, kTo: number): Geometry | null => {
    for (const extra of w > 0 ? [0, 10, 20, 30, 45, 60] : [0]) {
      // Small slides first (a dot on the edge slides wholly in or out),
      // stepping back a few percent at a time, only as far as it must.
      for (let k = kFrom; k <= kTo; k++) {
        for (const [nudge, side] of NUDGES) {
          const g = make(extra, 1 - 0.03 * k, nudge, side);
          if (needed(g) > 0.5) continue;
          // A half-cut dot is worse than one under the step controls. Only
          // a count below the best so far matters, so stop counting there
          // (a clean layout still has to be checked for lost players).
          const bad = badness(g, Math.max(1, fewest));
          if (bad === 0 && !lost(g)) return g;
          if (bad < fewest) {
            fewest = bad;
            fallback = g;
          }
        }
      }
    }
    return null;
  };
  // The app's search steps back by at most 45% (k up to 15). Our smallest
  // card (a 320 px phone) is smaller than any box the app lays out, so only
  // when that finds no clean fit does it step back further (to 25%): every
  // view the app's search fits comes out exactly as the app's.
  return searchZooms(0, 15) ?? searchZooms(16, 25) ?? fallback ?? make(0, 1);
}

/** StoryViews.question: the frozen question's camera. */
export function questionView(model: StoryModel): CamView {
  const at0 = model.story.players.map((p) => model.playerAt(p.id, 0));
  return framing(model.questionFraming(), {
    authored: !!model.story.camera.question,
    clear: at0,
    clearRect: model.hasStepText(false) ? CAPTION_STRIP : QUESTION_HUD,
    corner: stepPillSize(model.runInSteps.length),
    // Measured moments draw dots where they stand (relaxedAt is playerAt).
    keep: at0,
  });
}

/** StoryViews.revealAt: the reveal camera's framing key [i]. */
export function revealView(model: StoryModel, i: number): CamView {
  const s = model.story;
  const captions = model.hasStepText(true);
  const pager = model.revealPagerClear;
  const keep: P[] = [];
  for (const p of s.players) {
    keep.push(model.playerAt(p.id, 0));
    for (const k of model.revealTrackKeys(p.id)) keep.push(k);
  }
  for (const p of s.players)
    keep.push(model.playerAt(p.id, 0), model.playerAt(p.id, s.reveal.end));
  return framing(model.revealFramingAt(i), {
    authored: !!model.revealKeys() || !!s.camera.question,
    keep,
    clear: captions || pager ? model.revealClearPoints(i) : [],
    clearRect: captions ? CAPTION_STRIP : NO_RECT,
    corner: pager ? stepPillSize(model.revealSteps.length) : { w: 0, h: 0 },
  });
}

// Solved views by moment, view and box size: the search runs once each.
const solved = new Map<string, ViewBox>();

/** The question's (key 'q') or reveal key i's (key i) viewBox, solved once per box size. */
export function storyViewBox(
  model: StoryModel,
  key: "q" | number,
  width: number,
  height: number,
): ViewBox {
  const id = `${model.story.id}|${key}|${Math.round(width)}x${Math.round(height)}`;
  let v = solved.get(id);
  if (!v) {
    v = viewBoxFor(
      width,
      height,
      key === "q" ? questionView(model) : revealView(model, key),
    );
    if (solved.size > 400) solved.clear();
    solved.set(id, v);
  }
  return v;
}

/** The SVG viewBox for [view] in a drawing of width x height pixels. */
export function viewBoxFor(
  width: number,
  height: number,
  view: CamView,
): ViewBox {
  return solve(width, height, view).viewBox();
}
