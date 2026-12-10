// Key-moment engine: a port of the app's StorySpec sampling
// (frontend/lib/domain/match_mode/story_spec.dart on feat/365-match-mode-puzzles).
// Coordinates are metres on a 105 x 68 pitch; x runs from the deciding team's
// own goal (0) to the goal it attacks (105). Story time 0 is the frozen moment;
// negative is the run-in, positive the reveal.

export type P = [number, number];
export type Target = string | P;

export interface StoryPlayer {
  id: string;
  side: 'attack' | 'defend';
  x: number;
  y: number;
  gk?: boolean;
  est?: boolean;
}

export type Shade = 'green' | 'yellow' | 'red';
export type ArrowStyle = 'run' | 'pass' | 'carry' | 'shot' | 'press' | 'loft';

export interface StoryOption {
  id: string;
  label: string;
  icon: 'pass' | 'carry' | 'shot' | 'press' | 'run' | 'hold';
  arrow?: { from: Target; to: Target; style: ArrowStyle };
  shade: Shade;
  why: string;
}

export interface StoryBeat {
  type: string;
  at: number;
  until: number;
  target?: Target;
  from?: Target;
  to?: Target;
  width?: number;
  center?: P;
  radius?: number;
  points?: P[];
  players?: string[];
  x?: number;
  live?: boolean;
  style?: ArrowStyle;
  bend?: number;
  path?: [number, number, number][];
}

export interface StoryStep {
  at: number;
  text: string;
}

type RawBallKey = [number, string] | [number, number, number] | [number, number, number, string];

export interface Story {
  id: string;
  role: string;
  title: string;
  difficulty: number;
  question: string;
  you: string;
  facing: Record<string, number>;
  ball: P;
  players: StoryPlayer[];
  options: StoryOption[];
  answer: string;
  lesson: string;
  explanation: string;
  realPlay: string;
  runIn: { from: number; tracks?: Record<string, [number, number, number][]>; ball?: RawBallKey[]; steps?: StoryStep[] };
  reveal: {
    end: number;
    tracks?: Record<string, [number, number, number][]>;
    ball?: RawBallKey[];
    slowmo?: [number, number, number][];
    steps?: StoryStep[];
    beats: StoryBeat[];
    imaginedFrom?: number;
  };
  camera: {
    question?: P[];
    reveal?: P[] | { at: number; points: P[] }[];
    /** Keep dots out from under the reveal's step pager (default true). */
    pagerClear?: boolean;
  };
  tags: { target: string; text: string }[];
  bravo: Partial<Record<Shade, string>>;
  measured: boolean;
  source: { url: string; clipFrom: number; videoAttacksLeft?: boolean };
}

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: P, b: P, u: number): P => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// --- tracks ------------------------------------------------------------------

/** Cubic Hermite through keyframes with monotone Catmull-Rom tangents. An
 * authored track starts and ends at rest; a measured one is still moving. */
export class Track {
  readonly keys: { t: number; p: P }[];
  private readonly tangents: P[];

  constructor(raw: [number, number, number][], running: boolean) {
    this.keys = raw.map(([t, x, y]) => ({ t, p: [x, y] as P }));
    const k = this.keys;
    const mono = (i: number, axis: 0 | 1) => {
      const h0 = k[i].t - k[i - 1].t;
      const h1 = k[i + 1].t - k[i].t;
      const d0 = (k[i].p[axis] - k[i - 1].p[axis]) / h0;
      const d1 = (k[i + 1].p[axis] - k[i].p[axis]) / h1;
      if (d0 * d1 <= 0) return 0;
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    };
    const endSlope = (i: number): P => {
      const a = i === 0 ? k[0] : k[i - 1];
      const b = i === 0 ? k[1] : k[i];
      const h = b.t - a.t;
      return [(b.p[0] - a.p[0]) / h, (b.p[1] - a.p[1]) / h];
    };
    this.tangents = k.map((_, i) =>
      i === 0 || i === k.length - 1
        ? running && k.length > 1
          ? endSlope(i)
          : [0, 0]
        : [mono(i, 0), mono(i, 1)]
    );
  }

  private segment(t: number): number {
    const k = this.keys;
    if (t <= k[0].t) return -1;
    for (let i = 0; i + 1 < k.length; i++) if (t < k[i + 1].t) return i;
    return k.length - 1;
  }

  at(t: number): P {
    const i = this.segment(t);
    const k = this.keys;
    if (i < 0) return k[0].p;
    if (i >= k.length - 1) return k[k.length - 1].p;
    const a = k[i];
    const b = k[i + 1];
    const h = b.t - a.t;
    const s = (t - a.t) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    const ma = this.tangents[i];
    const mb = this.tangents[i + 1];
    return [
      h00 * a.p[0] + h10 * h * ma[0] + h01 * b.p[0] + h11 * h * mb[0],
      h00 * a.p[1] + h10 * h * ma[1] + h01 * b.p[1] + h11 * h * mb[1],
    ];
  }

  velocity(t: number): P {
    const i = this.segment(t);
    const k = this.keys;
    if (i < 0 || i >= k.length - 1) return [0, 0];
    const a = k[i];
    const b = k[i + 1];
    const h = b.t - a.t;
    const s = (t - a.t) / h;
    const s2 = s * s;
    const d00 = 6 * s2 - 6 * s;
    const d10 = 3 * s2 - 4 * s + 1;
    const d01 = -6 * s2 + 6 * s;
    const d11 = 3 * s2 - 2 * s;
    const ma = this.tangents[i];
    const mb = this.tangents[i + 1];
    return [
      (d00 * a.p[0] + d01 * b.p[0]) / h + d10 * ma[0] + d11 * mb[0],
      (d00 * a.p[1] + d01 * b.p[1]) / h + d10 * ma[1] + d11 * mb[1],
    ];
  }
}

// --- clock -------------------------------------------------------------------

interface ClockSegment {
  wallStart: number;
  wallEnd: number;
  storyStart: number;
  storyEnd: number;
}

/** Story time against wall time: slow motion stretches it, pauses freeze it. */
export class StoryClock {
  readonly segments: ClockSegment[];

  constructor(
    readonly start: number,
    readonly end: number,
    slowmo: [number, number, number][] = [],
    pauses: { at: number; length: number }[] = []
  ) {
    const segments: ClockSegment[] = [];
    if (end > start) {
      const cuts = new Set<number>([start, end]);
      for (const [from, to] of slowmo) for (const v of [from, to]) if (v > start && v < end) cuts.add(v);
      for (const p of pauses) if (p.at >= start && p.at <= end) cuts.add(p.at);
      const sorted = Array.from(cuts).sort((a, b) => a - b);
      let wall = 0;
      const pausesAt = (s: number) => {
        for (const p of pauses) {
          if (p.at === s && p.length > 0) {
            segments.push({ wallStart: wall, wallEnd: wall + p.length, storyStart: s, storyEnd: s });
            wall += p.length;
          }
        }
      };
      for (let i = 0; i + 1 < sorted.length; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        pausesAt(a);
        const mid = (a + b) / 2;
        let rate = 1;
        for (const [from, to, r] of slowmo) if (mid > from && mid < to) rate = Math.min(rate, r);
        const length = (b - a) / rate;
        segments.push({ wallStart: wall, wallEnd: wall + length, storyStart: a, storyEnd: b });
        wall += length;
      }
      pausesAt(end);
    }
    this.segments = segments;
  }

  get wallDuration(): number {
    return this.segments.length ? this.segments[this.segments.length - 1].wallEnd : 0;
  }

  storyAt(wall: number): number {
    if (!this.segments.length) return this.end;
    if (wall <= 0) return this.start;
    for (const s of this.segments) {
      if (wall <= s.wallEnd) {
        if (s.storyEnd === s.storyStart) return s.storyStart;
        const k = (wall - s.wallStart) / (s.wallEnd - s.wallStart);
        return s.storyStart + (s.storyEnd - s.storyStart) * k;
      }
    }
    return this.end;
  }

  wallAt(story: number, latest = false): number {
    if (!this.segments.length) return 0;
    if (story <= this.start) {
      if (!latest) return 0;
      let w = 0;
      for (const s of this.segments) if (s.storyStart === story && s.storyEnd === story) w = s.wallEnd;
      return w;
    }
    if (story >= this.end) return this.wallDuration;
    const order = latest ? [...this.segments].reverse() : this.segments;
    for (const s of order) {
      if (story < s.storyStart || story > s.storyEnd) continue;
      if (s.storyEnd === s.storyStart) return latest ? s.wallEnd : s.wallStart;
      const k = (story - s.storyStart) / (s.storyEnd - s.storyStart);
      return s.wallStart + (s.wallEnd - s.wallStart) * k;
    }
    return this.wallDuration;
  }
}

// --- ball keys ---------------------------------------------------------------

type Travel = 'linear' | 'out' | 'shot' | 'loft';

interface BallKey {
  t: number;
  point?: P;
  playerId?: string;
  travel: Travel;
}

const ease = (travel: Travel, u: number) =>
  travel === 'out' ? u * (1.6 - 0.6 * u) : travel === 'shot' ? u * (1.15 - 0.15 * u) : u;

function parseBall(raw: RawBallKey[] = []): BallKey[] {
  return raw.map((k) =>
    typeof k[1] === 'string'
      ? { t: k[0], playerId: k[1], travel: 'linear' as Travel }
      : { t: k[0], point: [k[1], k[2] as number] as P, travel: ((k[3] as Travel) || 'linear') as Travel }
  );
}

// --- the model ---------------------------------------------------------------

export const FEET_AHEAD = 0.8;
export const FEET_FULL_SPEED = 4;
export const BEAT_FADE_IN = 0.2;
export const BEAT_FADE_OUT = 0.25;
export const PAUSE_FADE_IN = 0.08;
const FEET_EASE = 0.25;

export class StoryModel {
  readonly byId: Map<string, StoryPlayer>;
  readonly runInTracks: Map<string, Track>;
  readonly revealTracks: Map<string, Track>;
  readonly runInBall: BallKey[];
  readonly revealBall: BallKey[];
  readonly runInClock: StoryClock;
  readonly revealClock: StoryClock;
  readonly revealSteps: number[];
  readonly runInSteps: number[];

  constructor(readonly story: Story) {
    this.byId = new Map(story.players.map((p) => [p.id, p]));
    const tracks = (raw: Record<string, [number, number, number][]> = {}) =>
      new Map(Object.entries(raw).map(([id, keys]) => [id, new Track(keys, story.measured)]));
    this.runInTracks = tracks(story.runIn.tracks);
    this.revealTracks = tracks(story.reveal.tracks);
    this.runInBall = parseBall(story.runIn.ball);
    this.revealBall = parseBall(story.reveal.ball);
    this.runInClock = new StoryClock(story.runIn.from, 0);
    this.revealClock = new StoryClock(
      0,
      story.reveal.end,
      story.reveal.slowmo,
      story.reveal.beats.filter((b) => b.type === 'pause').map((b) => ({ at: b.at, length: b.until - b.at }))
    );
    this.revealSteps = story.reveal.steps?.length ? story.reveal.steps.map((s) => s.at) : [0, story.reveal.end];
    this.runInSteps = story.runIn.steps?.length ? story.runIn.steps.map((s) => s.at) : [story.runIn.from];
  }

  private trackFor(id: string, t: number) {
    return t < 0 ? this.runInTracks.get(id) : this.revealTracks.get(id);
  }

  playerAt(id: string, t: number): P {
    const track = this.trackFor(id, t);
    if (track) return track.at(t);
    const p = this.byId.get(id);
    return p ? [p.x, p.y] : this.story.ball;
  }

  velocityOf(id: string, t: number): P {
    return this.trackFor(id, t)?.velocity(t) ?? [0, 0];
  }

  feetOf(id: string, t: number): P {
    const at = this.playerAt(id, t);
    const v = this.velocityOf(id, t);
    const speed = Math.hypot(v[0], v[1]);
    if (speed < 1e-6) return at;
    const ahead = FEET_AHEAD * Math.min(1, speed / FEET_FULL_SPEED);
    return [at[0] + (v[0] / speed) * ahead, at[1] + (v[1] / speed) * ahead];
  }

  resolve(target: Target, t: number): P {
    return typeof target === 'string' ? this.playerAt(target, t) : target;
  }

  private ballKeys(t: number) {
    return t < 0 ? this.runInBall : this.revealBall;
  }

  private ballSegment(keys: BallKey[], t: number): [BallKey, BallKey | null] | null {
    if (!keys.length || t < keys[0].t) return null;
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
    return [keys[i], i + 1 < keys.length ? keys[i + 1] : null];
  }

  private keyAt(k: BallKey, t: number): P {
    return k.point ?? this.feetOf(k.playerId!, t);
  }

  ballAt(t: number): P {
    const keys = this.ballKeys(t);
    if (!keys.length) return this.story.ball;
    const seg = this.ballSegment(keys, t);
    if (!seg) return this.keyAt(keys[0], t);
    const [a, b] = seg;
    if (!b) return this.keyAt(a, t);
    if (a.playerId && a.playerId === b.playerId) return this.feetOf(a.playerId, t);
    const from = this.keyAt(a, a.t);
    const to = this.keyAt(b, b.t);
    const span = b.t - a.t;
    const u = span <= 0 ? 1 : clamp01((t - a.t) / span);
    return lerp(from, to, ease(b.travel, u));
  }

  ballFree(t: number): boolean {
    const keys = this.ballKeys(t);
    const seg = this.ballSegment(keys, t);
    if (!seg || !seg[1]) return false;
    const [a, b] = seg;
    if (a.playerId && a.playerId === b!.playerId) return false;
    return dist(this.keyAt(a, a.t), this.keyAt(b!, b!.t)) > 0.05;
  }

  /** The lofted flight the ball is on at t, if any. */
  loftAt(t: number): { from: P; to: P; u: number } | null {
    const seg = this.ballSegment(this.ballKeys(t), t);
    if (!seg || !seg[1] || seg[1].travel !== 'loft') return null;
    const [a, b] = seg as [BallKey, BallKey];
    const span = b.t - a.t;
    const u = span <= 0 ? 1 : clamp01((t - a.t) / span);
    if (u >= 1) return null;
    return { from: this.keyAt(a, a.t), to: this.keyAt(b, b.t), u };
  }

  ballHeight(t: number): number {
    const l = this.loftAt(t);
    return l ? 4 * l.u * (1 - l.u) : 0;
  }

  /** Who has the ball at t and how firmly (eases off and on over 0.25 s). */
  ballOwnerAt(t: number): { id: string | null; w: number } {
    const keys = [...this.runInBall, ...this.revealBall];
    if (!keys.length) return { id: null, w: 0 };
    const seg = this.ballSegment(keys, t);
    if (!seg) return { id: keys[0].playerId ?? null, w: keys[0].playerId ? 1 : 0 };
    const [a, b] = seg;
    if (!b && a.playerId) return { id: a.playerId, w: 1 };
    if (b && a.playerId && a.playerId === b.playerId) return { id: a.playerId, w: 1 };
    let last: BallKey | undefined;
    let next: BallKey | undefined;
    for (const k of keys) {
      if (!k.playerId) continue;
      if (k.t <= t) last = k;
      else {
        next = k;
        break;
      }
    }
    if (last && next && last.playerId === next.playerId && next.t - last.t <= 2 * FEET_EASE) return { id: last.playerId!, w: 1 };
    const leaving = last ? 1 - clamp01((t - last.t) / FEET_EASE) : 0;
    const arriving = next ? 1 - clamp01((next.t - t) / FEET_EASE) : 0;
    if (leaving <= 0 && arriving <= 0) return { id: null, w: 0 };
    return leaving >= arriving ? { id: last!.playerId!, w: leaving } : { id: next!.playerId!, w: arriving };
  }

  /** When "you" plays the ball in the reveal (your glow fades then). */
  get youReleasedAt(): number | null {
    const keys = this.revealBall;
    let last = -1;
    keys.forEach((k, i) => {
      if (k.playerId === this.story.you) last = i;
    });
    if (last < 0 || last === keys.length - 1) return null;
    return keys[last].t;
  }

  youGlowAt(t: number): number {
    const at = this.youReleasedAt;
    return at == null ? 1 : 1 - clamp01((t - at) / 0.3);
  }

  // --- beats ---

  beatWindow(b: StoryBeat): { wallIn: number; wallOut: number } {
    const c = this.revealClock;
    const wallIn = c.wallAt(b.at);
    const wallOut = b.type === 'pause' ? wallIn + (b.until - b.at) : c.wallAt(b.until, true);
    return { wallIn, wallOut: Math.max(wallIn, wallOut) };
  }

  beatAlpha(b: StoryBeat, wall: number): number {
    const w = this.beatWindow(b);
    const inSeconds = b.type === 'pause' ? PAUSE_FADE_IN : BEAT_FADE_IN;
    const fadeIn = clamp01((wall - w.wallIn) / inSeconds);
    const outSeconds =
      b.until < this.story.reveal.end - 1e-9
        ? Math.max(0.01, Math.min(BEAT_FADE_OUT, this.revealClock.wallDuration - w.wallOut))
        : BEAT_FADE_OUT;
    const fadeOut = clamp01((wall - w.wallOut) / outSeconds);
    return fadeIn * (1 - fadeOut);
  }

  activeBeats(wall: number): [StoryBeat, number][] {
    const out: [StoryBeat, number][] = [];
    for (const b of this.story.reveal.beats) {
      const a = this.beatAlpha(b, wall);
      if (a > 0) out.push([b, a]);
    }
    return out;
  }

  /** How far an arrow beat has drawn: done by the first pause inside it. */
  arrowProgress(b: StoryBeat, t: number): number {
    let end = b.until;
    for (const p of this.story.reveal.beats) if (p.type === 'pause' && p.at > b.at && p.at < end) end = p.at;
    const span = end - b.at;
    if (span <= 0) return t >= b.at ? 1 : 0;
    return clamp01((t - b.at) / span);
  }

  linePoints(b: StoryBeat, t: number): P[] {
    if (b.players && b.players.length >= 2) {
      const at = b.live === false ? b.at : t;
      return b.players.map((id) => this.playerAt(id, at));
    }
    return [
      [b.x ?? 52.5, 0],
      [b.x ?? 52.5, 68],
    ];
  }

  /** The player a run, carry or press arrow belongs to (for its team colour). */
  moverOf(b: StoryBeat): string | null {
    if (b.type === 'pulled') return typeof b.target === 'string' ? b.target : null;
    if (!b.from) return null;
    if (typeof b.from === 'string') return b.from;
    const start = b.from;
    const isBall = b.style === 'pass' || b.style === 'loft' || b.style === 'shot';
    const end = isBall || !b.to ? null : this.resolve(b.to, b.until);
    let best: string | null = null;
    let bestScore = isBall ? 3 : 8;
    for (const p of this.story.players) {
      const score = dist(this.playerAt(p.id, b.at), start) + (end ? dist(this.playerAt(p.id, b.until), end) : 0);
      if (score < bestScore) {
        bestScore = score;
        best = p.id;
      }
    }
    return best;
  }

  // --- steps ---

  stepTextAt(t: number, revealing: boolean): string | null {
    const steps = (revealing ? this.story.reveal.steps : this.story.runIn.steps) ?? [];
    let text: string | null = null;
    for (const s of steps) if (s.at <= t + 1e-3) text = s.text;
    return text;
  }

  static stepAt(steps: number[], t: number): number {
    let i = 0;
    steps.forEach((s, k) => {
      if (s <= t + 1e-3) i = k;
    });
    return i;
  }

  // --- camera ---

  framingPoints(): P[] {
    const s = this.story;
    const pts: P[] = [s.ball, this.playerAt(s.you, 0)];
    for (const o of s.options) if (o.icon !== 'shot' && o.arrow) pts.push(this.resolve(o.arrow.to, 0));
    this.revealTracks.forEach((tr) => tr.keys.forEach((k) => pts.push(k.p)));
    for (const k of this.revealBall) if (k.point && k.travel !== 'shot') pts.push(k.point);
    return pts;
  }

  questionFraming(): P[] {
    return this.story.camera.question ?? this.framingPoints();
  }

  revealKeys(): { at: number; points: P[] }[] | null {
    const r = this.story.camera.reveal;
    if (!r || !r.length) return null;
    if (Array.isArray(r[0])) return [{ at: 0, points: r as P[] }];
    return r as { at: number; points: P[] }[];
  }

  revealKeyAt(t: number): number {
    const keys = this.revealKeys();
    if (!keys) return 0;
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].at <= t + 1e-9) i++;
    return i;
  }

  revealFramingAt(i: number): P[] {
    const keys = this.revealKeys();
    const from = keys ? keys[i].at : 0;
    const until = !keys || i + 1 >= keys.length ? Infinity : keys[i + 1].at;
    const pts: P[] = [...(keys ? keys[i].points : this.story.camera.question ?? this.framingPoints())];
    for (const b of this.story.reveal.beats) {
      if (b.at < from - 1e-9 || b.at >= until) continue;
      if (b.type === 'pulled' && b.from && b.target) pts.push(this.resolve(b.from, 0), this.resolve(b.target, b.at));
      if ((b.type === 'arrow' || b.type === 'lane') && b.from && b.to) pts.push(this.resolve(b.from, b.at), this.resolve(b.to, b.until));
      if (b.type === 'zone') {
        if (b.points) pts.push(...b.points);
        else if (b.center && b.radius) {
          const [x, y] = b.center;
          const r = b.radius;
          pts.push([x + r, y], [x - r, y], [x, y + r], [x, y - r]);
        }
      }
    }
    return pts;
  }

  /**
   * Whether the reveal's camera keeps dots out from under the step pager's
   * corner: the pager shows (more than one step) and the story doesn't opt
   * out (camera.pagerClear: false, as the app's first ten do).
   */
  get revealPagerClear(): boolean {
    return this.story.camera.pagerClear !== false && this.revealSteps.length > 1;
  }

  /** Whether the run-in (false) or reveal (true) has authored steps, which carry captions. */
  hasStepText(revealing: boolean): boolean {
    return ((revealing ? this.story.reveal.steps : this.story.runIn.steps) ?? []).length > 0;
  }

  /** Where player [id]'s reveal track has its keys. */
  revealTrackKeys(id: string): P[] {
    return this.revealTracks.get(id)?.keys.map((k) => k.p) ?? [];
  }

  /** Every player, at 13 times through reveal camera key [i]'s part of the reveal. */
  revealClearPoints(i: number): P[] {
    const keys = this.revealKeys();
    const from = keys ? keys[i].at : 0;
    const until = !keys || i + 1 >= keys.length ? this.story.reveal.end : keys[i + 1].at;
    const pts: P[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = from + ((until - from) * k) / 12;
      for (const p of this.story.players) pts.push(this.playerAt(p.id, t));
    }
    return pts;
  }

  /** Whether the story's own camera sets the framing (tighter limits). */
  get authoredCamera(): boolean {
    return !!this.story.camera.question || !!this.story.camera.reveal;
  }
}
