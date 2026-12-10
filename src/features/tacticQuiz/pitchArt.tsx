import React from 'react';
import { P } from './story';

export const PITCH_LENGTH = 105;
export const PITCH_WIDTH = 68;
const MARGIN = 3;

// Same palette as the app's PitchColors (our own colours, not either team's kit).
export const PITCH = {
  grassLight: '#3E8E41',
  grassDark: '#367D39',
  line: 'rgba(255,255,255,0.8)',
  attack: '#F9CC53',
  attackKeeper: '#FA8211',
  defend: '#E5484D',
  defendKeeper: '#8E4EC6',
  outline: '#1B1B1F',
  best: '#7CFF6B',
  wrong: '#FF6B6B',
  okay: '#FFDC4D',
  option: 'rgba(255,255,255,0.9)',
};

/** Pitch metres to drawing units: the attacked goal (x = 105) is the top. */
export const sx = (p: P) => p[1];
export const sy = (p: P) => PITCH_LENGTH - p[0];

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Frames points with grass round them, like the app's PitchView.framing: a
 * story's own camera may zoom to 12 m; the automatic framing keeps 35 m across
 * and 53 m along. `topFrac` of the height is left free at the top for the HUD.
 */
export function frameView(
  points: P[],
  opts: { aspect: number; authored: boolean; topFrac?: number }
): ViewBox {
  const pad = opts.authored ? 3 : 9;
  const minAcross = opts.authored ? 12 : 35;
  const minAlong = opts.authored ? 12 : 53;
  const xs = points.map(sx);
  const ys = points.map(sy);
  const x0 = Math.min(...xs) - pad;
  const x1 = Math.max(...xs) + pad;
  const y0 = Math.min(...ys) - pad;
  const y1 = Math.max(...ys) + pad;
  const topFrac = opts.topFrac ?? 0;
  let w = Math.max(x1 - x0, minAcross);
  let h = Math.max(y1 - y0, minAlong) / (1 - topFrac);
  if (w / h > opts.aspect) h = w / opts.aspect;
  else w = h * opts.aspect;
  const maxH = PITCH_LENGTH + 2 * MARGIN;
  if (h > maxH / (1 - topFrac)) {
    h = maxH / (1 - topFrac);
    w = h * opts.aspect;
  }
  const cx = (x0 + x1) / 2;
  // The free band sits on top, so the framed area is centred below it.
  const cy = (y0 + y1) / 2 - (h * topFrac) / 2;
  const clamp = (c: number, half: number, lo: number, hi: number) =>
    hi - lo <= 2 * half ? (lo + hi) / 2 : Math.min(Math.max(c, lo + half), hi - half);
  const fx = clamp(cx, w / 2, -MARGIN, PITCH_WIDTH + MARGIN);
  const fy = clamp(cy, h / 2, -MARGIN - h * topFrac, PITCH_LENGTH + MARGIN);
  return { x: fx - w / 2, y: fy - h / 2, w, h };
}

/** The step pager's size in CSS pixels (as drawn by StoryPuzzleScreen's StepPill). */
export function pagerSize(steps: number): { w: number; h: number } {
  return { w: 2 * 30 + steps * 14 + 8, h: 32 };
}

/**
 * The app's camera.pagerClear: no [clear] point's dot may sit under the step
 * pager in the drawing's bottom-right corner ([inset] px in). If one does,
 * the view steps back (zooms out a little at a time, first about its centre,
 * then holding its top-left so the play slides away from the corner) until
 * none does. Unchanged if nothing is under it or nothing clears it.
 */
export function clearPagerCorner(
  view: ViewBox,
  clear: P[],
  opts: { widthPx: number; pager: { w: number; h: number }; inset?: number }
): ViewBox {
  const inset = opts.inset ?? 8;
  const under = (v: ViewBox) => {
    const scale = opts.widthPx / v.w; // px per metre
    const r = Math.max(5, 1.55 * Math.sqrt(scale * 4)) / scale + 2 / scale; // a dot's radius, plus a little
    const x1 = v.x + v.w - inset / scale + r;
    const x0 = x1 - r - opts.pager.w / scale - r;
    const y1 = v.y + v.h - inset / scale + r;
    const y0 = y1 - r - opts.pager.h / scale - r;
    return clear.some((p) => {
      const X = sx(p);
      const Y = sy(p);
      return X > x0 && X < x1 && Y > y0 && Y < y1;
    });
  };
  if (!clear.length || !under(view)) return view;
  for (let z = 1.04; z <= 2.0001; z += 0.04) {
    for (const anchor of [0.5, 0.25, 0]) {
      const w = view.w * z;
      const h = view.h * z;
      const v = { x: view.x - (w - view.w) * anchor, y: view.y - (h - view.h) * anchor, w, h };
      if (!under(v)) return v;
    }
  }
  return view;
}

export function lerpView(a: ViewBox, b: ViewBox, u: number): ViewBox {
  const k = u * u * (3 - 2 * u);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k };
}

export function PitchMarkings({ stroke }: { stroke: number }) {
  const line = { fill: 'none', stroke: PITCH.line, strokeWidth: stroke };
  const box = (x0: number, y0: number, x1: number, y1: number, key: string) => (
    <rect
      key={key}
      x={Math.min(y0, y1)}
      y={PITCH_LENGTH - Math.max(x0, x1)}
      width={Math.abs(y1 - y0)}
      height={Math.abs(x1 - x0)}
      {...line}
    />
  );
  const stripes = [];
  const h = PITCH_LENGTH / 12;
  for (let i = -4; i < 16; i += 2) {
    stripes.push(<rect key={`s${i}`} x={-60} y={i * h} width={PITCH_WIDTH + 120} height={h} fill={PITCH.grassLight} />);
  }
  return (
    <g>
      <rect x={-60} y={-60} width={PITCH_WIDTH + 120} height={PITCH_LENGTH + 120} fill={PITCH.grassDark} />
      {stripes}
      <rect x={0} y={0} width={PITCH_WIDTH} height={PITCH_LENGTH} {...line} />
      <line x1={0} y1={PITCH_LENGTH / 2} x2={PITCH_WIDTH} y2={PITCH_LENGTH / 2} {...line} />
      <circle cx={34} cy={PITCH_LENGTH / 2} r={9.15} {...line} />
      <circle cx={34} cy={PITCH_LENGTH / 2} r={0.45} fill={PITCH.line} />
      {[0, PITCH_LENGTH].map((end) => {
        const dir = end === 0 ? 1 : -1;
        const spotY = PITCH_LENGTH - (end + dir * 11);
        const arcY = PITCH_LENGTH - (end + dir * 16.5);
        const dx = Math.sqrt(9.15 * 9.15 - 5.5 * 5.5);
        const sweep = end === 0 ? 1 : 0;
        return (
          <g key={end}>
            {box(end, 13.84, end + dir * 16.5, 54.16, `pb${end}`)}
            {box(end, 24.84, end + dir * 5.5, 43.16, `sb${end}`)}
            {box(end, 30.34, end - dir * 2, 37.66, `g${end}`)}
            <circle cx={34} cy={spotY} r={0.45} fill={PITCH.line} />
            <path d={`M ${34 - dx} ${arcY} A 9.15 9.15 0 0 ${sweep} ${34 + dx} ${arcY}`} {...line} />
          </g>
        );
      })}
    </g>
  );
}
