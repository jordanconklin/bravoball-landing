// Draws one frame of a key moment as SVG, in the app's StoryPainter order:
// beats under the dots, option arrows (question), your rejected pick (early in
// the reveal), the ball's trail, your glow, the players, the ball, letter
// badges and role tags. No words on the pitch (the app's rule).
import React from 'react';
import { PITCH, PitchMarkings, sx, sy, ViewBox } from './pitchArt';
import { P, StoryBeat, StoryModel, StoryOption } from './story';

const LETTERS = 'ABCD';

interface Props {
  model: StoryModel;
  /** Wall-clock seconds into the run-in (question) or the reveal. */
  wall: number;
  revealing: boolean;
  view: ViewBox;
  /** Drawn width in CSS pixels, for marker sizes that match the app. */
  widthPx: number;
  /** 0..1: how far the option arrows have come in (question only). */
  optionsIn: number;
  chosenId?: string | null;
  /** 0..1, loops: the pulse ring round you on the question. */
  pulse?: number;
}

const scr = (p: P): P => [sx(p), sy(p)];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const len = (v: P) => Math.hypot(v[0], v[1]);

/** A straight, bent or lofted path between two screen points, with its end direction. */
function pathBetween(from: P, to: P, opts: { bend?: number; loft?: boolean; dribble?: number }) {
  const d = sub(to, from);
  const l = len(d) || 1;
  let c: P | null = null;
  if (opts.loft) {
    const rise = Math.min(0.12 * l, 12);
    c = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 2 * rise];
  } else if (opts.bend) {
    const n: P = [d[1] / l, -d[0] / l];
    c = [(from[0] + to[0]) / 2 + n[0] * opts.bend * l, (from[1] + to[1]) / 2 + n[1] * opts.bend * l];
  } else if (opts.dribble) {
    const n: P = [-d[1] / l, d[0] / l];
    const k = Math.min(opts.dribble, l * 0.15);
    c = [(from[0] + to[0]) / 2 + n[0] * k, (from[1] + to[1]) / 2 + n[1] * k];
  }
  const dPath = c ? `M ${from[0]} ${from[1]} Q ${c[0]} ${c[1]} ${to[0]} ${to[1]}` : `M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`;
  const tail = c ? sub(to, c) : d;
  const tl = len(tail) || 1;
  return { d: dPath, dir: [tail[0] / tl, tail[1] / tl] as P };
}

function head(at: P, dir: P, size: number, fill: string, opacity = 1) {
  const px = -dir[1];
  const py = dir[0];
  const back: P = [at[0] - dir[0] * size, at[1] - dir[1] * size];
  return (
    <polygon
      points={`${at[0]},${at[1]} ${back[0] + px * size * 0.55},${back[1] + py * size * 0.55} ${back[0] - px * size * 0.55},${back[1] - py * size * 0.55}`}
      fill={fill}
      opacity={opacity}
    />
  );
}

export function StoryPitch({ model, wall, revealing, view, widthPx, optionsIn, chosenId, pulse = 0 }: Props) {
  const s = model.story;
  const clock = revealing ? model.revealClock : model.runInClock;
  const t = clock.storyAt(Math.max(0, wall));
  const scale = widthPx / view.w; // px per metre
  const ui = (m: number) => (m * Math.sqrt(scale * 4)) / scale; // the app's marker size, in metres
  const px = (n: number) => n / scale; // CSS pixels in metres
  const dot = Math.max(px(5), ui(1.55));
  const ballR = Math.max(px(3), dot * 0.55);
  const badgeR = Math.max(px(8), ui(2.1));
  const outline = Math.max(px(1.2), dot * 0.16);

  const players = s.players.map((p) => ({ p, at: scr(model.playerAt(p.id, t)) }));
  const screenOf = (id: string) => scr(model.playerAt(id, t));
  const beats = revealing ? model.activeBeats(wall) : [];

  // --- option arrows (question) ---
  const optionArrow = (o: StoryOption) => {
    const a = o.arrow;
    if (!a || o.icon === 'hold') return null;
    const from = scr(model.resolve(a.from, 0));
    let to = scr(model.resolve(a.to, 0));
    const d = sub(to, from);
    if (len(d) < px(2) * 1) return null;
    const minArrow = px(28);
    if (typeof a.to !== 'string' && len(d) > 0.5 && len(d) < minArrow) to = [from[0] + (d[0] / len(d)) * minArrow, from[1] + (d[1] / len(d)) * minArrow];
    const longPass = a.style === 'pass' && len(d) > 40;
    const path = pathBetween(from, to, {
      loft: a.style === 'loft',
      dribble: a.style === 'carry' || a.style === 'run' || a.style === 'press' ? ui(2.5) : 0,
      bend: longPass ? 0.12 : 0,
    });
    return { from, to, ...path };
  };

  // Badges sit past the arrow's end, pushed off any dot they would cover.
  const badges = s.options.map((o, i) => {
    const arrow = optionArrow(o);
    const you = screenOf(s.you);
    let at: P;
    if (!arrow) {
      const r = dot * 2.1;
      at = [you[0] + 0.7071 * r + badgeR, you[1] - 0.7071 * r - badgeR];
    } else {
      const d = sub(arrow.to, arrow.from);
      const l = len(d) || 1;
      at = [arrow.to[0] + (d[0] / l) * (badgeR + dot * 0.6), arrow.to[1] + (d[1] / l) * (badgeR + dot * 0.6)];
    }
    const covering = (spot: P) => players.find(({ at: c }) => len(sub(c, spot)) < dot + badgeR * 0.9);
    for (let k = 0; k < 6; k++) {
      const hit = covering(at);
      if (!hit) break;
      const away = sub(at, hit.at);
      const l = len(away) || 1;
      at = [hit.at[0] + (away[0] / l) * (dot + badgeR), hit.at[1] + (away[1] / l) * (dot + badgeR)];
    }
    // Inside the card, clear of the replay button and caption along the top
    // and the step pill in the bottom-right corner.
    const minX = view.x + badgeR + px(4);
    const maxX = view.x + view.w - badgeR - px(4);
    const minY = view.y + px(48) + badgeR;
    const maxY = view.y + view.h - badgeR - px(4);
    at = [Math.min(maxX, Math.max(minX, at[0])), Math.min(maxY, Math.max(minY, at[1]))];
    if (at[0] > view.x + view.w - px(130) && at[1] > view.y + view.h - px(44) - badgeR) at = [at[0], view.y + view.h - px(44) - badgeR];
    return { o, letter: LETTERS[i], at, arrow };
  });

  // --- beats under the dots ---
  const teamTint = (id: string | null) => {
    const side = id ? model.byId.get(id)?.side : undefined;
    return side === 'defend' ? '#FF9A9C' : side === 'attack' ? '#FFE38F' : '#FFFFFF';
  };

  const drawBeat = (b: StoryBeat, a: number, key: number) => {
    switch (b.type) {
      case 'zone': {
        if (b.center && b.radius) {
          const c = scr(b.center);
          return (
            <g key={key} opacity={a}>
              <circle cx={c[0]} cy={c[1]} r={b.radius} fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.75)" strokeWidth={Math.max(px(1.2), ui(0.3))} />
            </g>
          );
        }
        if (b.points) {
          return (
            <polygon
              key={key}
              opacity={a}
              points={b.points.map((p) => scr(p).join(',')).join(' ')}
              fill="rgba(255,255,255,0.22)"
              stroke="rgba(255,255,255,0.75)"
              strokeWidth={Math.max(px(1.2), ui(0.3))}
            />
          );
        }
        return null;
      }
      case 'lane': {
        if (!b.from || !b.to) return null;
        const from = scr(model.resolve(b.from, t));
        const to = scr(model.resolve(b.to, t));
        const path = pathBetween(from, to, { loft: b.style === 'loft', bend: b.bend });
        return (
          <g key={key} opacity={a}>
            <path d={path.d} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth={b.width ?? 3} strokeLinecap="round" />
            <path d={path.d} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={Math.max(px(1), ui(0.2))} strokeDasharray={`${ui(0.6)} ${ui(0.9)}`} strokeLinecap="round" />
          </g>
        );
      }
      case 'line': {
        const pts = model.linePoints(b, t).map(scr);
        if (pts.length < 2) return null;
        const first = pts[0];
        const last = pts[pts.length - 1];
        const ext = (p: P, q: P): P => {
          const d = sub(p, q);
          const l = len(d) || 1;
          return [p[0] + (d[0] / l) * 3, p[1] + (d[1] / l) * 3];
        };
        const all = [ext(first, pts[1]), ...pts, ext(last, pts[pts.length - 2])];
        return (
          <polyline
            key={key}
            opacity={a}
            points={all.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth={Math.max(px(1.5), ui(0.35))}
            strokeDasharray={`${ui(1.2)} ${ui(0.9)}`}
            strokeLinecap="round"
          />
        );
      }
      case 'pulled': {
        if (!b.from || !b.target) return null;
        const was = scr(model.resolve(b.from, 0));
        const now = scr(model.resolve(b.target, t));
        return (
          <g key={key} opacity={a}>
            <line x1={was[0]} y1={was[1]} x2={now[0]} y2={now[1]} stroke="rgba(255,255,255,0.55)" strokeWidth={px(1.2)} strokeDasharray={`${px(3)} ${px(3)}`} />
            <circle cx={was[0]} cy={was[1]} r={dot} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={px(1.5)} strokeDasharray={`${px(2.5)} ${px(2)}`} />
          </g>
        );
      }
      case 'arrow': {
        if (!b.from || !b.to) return null;
        const from = scr(model.resolve(b.from, b.at));
        const to = scr(model.resolve(b.to, b.until));
        const k = model.arrowProgress(b, t);
        if (k <= 0) return null;
        const style = b.style ?? 'pass';
        const ballArrow = style === 'pass' || style === 'loft' || style === 'shot';
        const color = ballArrow ? '#FFFFFF' : teamTint(model.moverOf(b));
        const path = pathBetween(from, to, { loft: style === 'loft', bend: b.bend, dribble: style === 'carry' ? ui(1.5) : 0 });
        const width = Math.max(px(1.8), ui(style === 'shot' ? 0.6 : 0.45));
        // Runs and presses are dashed, as in the app (fading in as they draw).
        const dashed = style === 'run' || style === 'press';
        const dash = Math.max(0.02, ui(1.3) / Math.max(1e-6, Math.hypot(to[0] - from[0], to[1] - from[1])));
        return (
          <g key={key} opacity={a}>
            <path
              d={path.d}
              fill="none"
              stroke={color}
              strokeWidth={width}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={dashed ? `${dash} ${dash}` : `${k} 1`}
              opacity={dashed ? k : 1}
            />
            {k >= 0.98 && head(to, path.dir, Math.max(px(7), ui(1.4)), color)}
          </g>
        );
      }
      case 'ring': {
        if (!b.target) return null;
        const c = typeof b.target === 'string' ? screenOf(b.target) : scr(b.target);
        const phase = (wall * 1.6) % 1;
        return (
          <g key={key} opacity={a}>
            <circle cx={c[0]} cy={c[1]} r={dot * 1.7} fill="none" stroke="rgba(255,255,255,0.95)" strokeWidth={Math.max(px(1.8), dot * 0.25)} />
            <circle cx={c[0]} cy={c[1]} r={dot * (1.7 + 0.8 * phase)} fill="none" stroke="#FFFFFF" strokeOpacity={0.5 * (1 - phase)} strokeWidth={Math.max(px(1.2), dot * 0.15)} />
          </g>
        );
      }
      case 'trail': {
        if (!b.players) return null;
        return (
          <g key={key} opacity={a}>
            {b.players.flatMap((id) =>
              [1, 2, 3, 4, 5].map((i) => {
                const p = scr(model.playerAt(id, Math.max(b.at, t - i * 0.12)));
                const f = 1 - i / 6;
                return <circle key={`${id}${i}`} cx={p[0]} cy={p[1]} r={dot * (0.35 + 0.4 * f)} fill="rgba(255,255,255,1)" opacity={0.35 * f} />;
              })
            )}
          </g>
        );
      }
      case 'goal': {
        const flash = 0.5 + 0.5 * Math.sin(wall * 14);
        return <rect key={key} x={30.34} y={-2.4} width={7.32} height={2.4} fill="#FFFFFF" opacity={a * (0.35 + 0.5 * flash)} />;
      }
      default:
        return null;
    }
  };

  // --- ball ---
  const ball = scr(model.ballAt(t));
  let ballAt = ball;
  let ballSize = 1;
  const loft = model.loftAt(t);
  if (loft) {
    const h = model.ballHeight(t);
    ballSize = 1 + 0.45 * h;
    const from = scr(loft.from);
    const to = scr(loft.to);
    ballAt = [ball[0], ball[1] - Math.min(0.12 * len(sub(to, from)), 12) * h];
  } else {
    const owner = model.ballOwnerAt(t);
    if (owner.id && owner.w > 0) {
      const c = screenOf(owner.id);
      const v = model.velocityOf(owner.id, t);
      const speed = Math.hypot(v[0], v[1]);
      const dir: P = speed > 0.3 ? [v[1] / speed, -v[0] / speed] : [0.7071, 0.7071];
      const e = owner.w * owner.w * (3 - 2 * owner.w);
      const feet: P = [c[0] + dir[0] * (dot + ballR * 0.85), c[1] + dir[1] * (dot + ballR * 0.85)];
      ballAt = [ballAt[0] + (feet[0] - ball[0]) * e, ballAt[1] + (feet[1] - ball[1]) * e];
      ballSize = 1 - 0.2 * e;
    }
  }
  const trail: P[] = [];
  if (!loft) {
    let last = model.ballAt(t);
    for (let k = 1; k <= 8; k++) {
      const w = wall - k * 0.05;
      if (w < 0) break;
      const st = clock.storyAt(w);
      if (!model.ballFree(st)) continue;
      const p = model.ballAt(st);
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.15) continue;
      trail.push(scr(p));
      last = p;
    }
  }

  // --- your glow ---
  const you = screenOf(s.you);
  const glow = revealing ? 0.5 * model.youGlowAt(t) : 1;
  const optionAlpha = revealing ? Math.max(0, 1 - wall * 3) : optionsIn;
  const chosenK = revealing && chosenId && chosenId !== s.answer ? Math.max(0, Math.min(1, 1 - (wall - 0.8) / 0.6)) : 0;
  const chosen = chosenId ? s.options.find((o) => o.id === chosenId) : undefined;
  const chosenArrow = chosen && chosenK > 0 ? optionArrow(chosen) : null;

  const gradId = `glow-${s.id}`;
  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={`2D pitch: ${s.question}`}
      style={{ display: 'block' }}
    >
      <defs>
        <radialGradient id={gradId}>
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.5} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
        </radialGradient>
      </defs>
      <PitchMarkings stroke={Math.max(px(1.2), 0.3)} />
      {beats.map(([b, a], i) => drawBeat(b, a, i))}

      {optionAlpha > 0 &&
        badges.map(({ o, arrow }) =>
          arrow ? (
            <g key={o.id} opacity={0.75 * optionAlpha} data-testid={`option-arrow-${o.id}`}>
              <path d={arrow.d} fill="none" stroke="#FFFFFF" strokeWidth={Math.max(px(1.4), ui(0.45))} strokeDasharray={`${ui(1.6)} ${ui(1.1)}`} strokeLinecap="round" />
              {head(arrow.to, arrow.dir, Math.max(px(7), ui(1.3)), '#FFFFFF')}
            </g>
          ) : null
        )}
      {chosenArrow && (
        <g opacity={0.85 * chosenK}>
          <path d={chosenArrow.d} fill="none" stroke={PITCH.wrong} strokeWidth={Math.max(px(1.6), ui(0.5))} strokeDasharray={`${ui(1.2)} ${ui(0.9)}`} strokeLinecap="round" />
          {head(chosenArrow.to, chosenArrow.dir, Math.max(px(7), ui(1.3)), PITCH.wrong)}
        </g>
      )}

      {trail.map((p, k) => {
        const f = 1 - (k + 1) / (trail.length + 1);
        return <circle key={`tr${k}`} cx={p[0]} cy={p[1]} r={ballR * (0.35 + 0.25 * f)} fill="#FFFFFF" opacity={0.75 * f} />;
      })}

      {glow > 0 && <circle cx={you[0]} cy={you[1]} r={dot * 2.6} fill={`url(#${gradId})`} opacity={glow} />}

      {players.map(({ p, at }) => {
        const fill = p.side === 'attack' ? (p.gk ? PITCH.attackKeeper : PITCH.attack) : p.gk ? PITCH.defendKeeper : PITCH.defend;
        return (
          <g key={p.id}>
            <circle cx={at[0] + dot * 0.12} cy={at[1] + dot * 0.2} r={dot} fill="rgba(0,0,0,0.25)" />
            <circle cx={at[0]} cy={at[1]} r={dot} fill={fill} stroke={PITCH.outline} strokeWidth={outline} />
          </g>
        );
      })}

      {!revealing && (
        <circle cx={you[0]} cy={you[1]} r={dot * (1.5 + 0.9 * pulse)} fill="none" stroke="#FFFFFF" strokeOpacity={0.55 * (1 - pulse)} strokeWidth={Math.max(px(1.5), dot * 0.28)} />
      )}

      {loft && <ellipse cx={ball[0]} cy={ball[1]} rx={ballR * 1.3} ry={ballR * 0.75} fill="rgba(0,0,0,0.4)" />}
      <circle cx={ballAt[0] + ballR * 0.25} cy={ballAt[1] + ballR * 0.35} r={ballR * ballSize} fill="rgba(0,0,0,0.35)" />
      <circle cx={ballAt[0]} cy={ballAt[1]} r={ballR * ballSize} fill="#FFFFFF" stroke={PITCH.outline} strokeWidth={ballR * 0.3} />

      {optionAlpha > 0 &&
        s.options
          .filter((o) => !optionArrow(o))
          .map((o) => (
            <circle key={`hold${o.id}`} cx={you[0]} cy={you[1]} r={dot * 2.1} fill="none" stroke="#FFFFFF" strokeOpacity={0.75 * optionAlpha} strokeWidth={Math.max(px(1.4), ui(0.4))} strokeDasharray={`${ui(1)} ${ui(0.8)}`} />
          ))}

      {optionAlpha > 0 &&
        badges.map(({ o, letter, at }) => (
          <g key={`b${o.id}`} transform={`translate(${at[0]} ${at[1]})`} opacity={optionAlpha}>
            <circle r={badgeR} fill="#FFFFFF" stroke={PITCH.outline} strokeWidth={badgeR * 0.14} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={badgeR * 1.15} fontWeight={800} fontFamily="Poppins, sans-serif" fill={PITCH.outline}>
              {letter}
            </text>
          </g>
        ))}

      {!revealing &&
        s.tags.map((tag) => {
          const c = screenOf(tag.target);
          const h = px(15);
          const w = px(9 + tag.text.length * 8);
          const x = c[0] + dot + px(3);
          const y = c[1] - h / 2;
          return (
            <g key={`tag${tag.target}`} opacity={optionsIn}>
              <rect x={x} y={y} width={w} height={h} rx={px(4)} fill="#FFFFFF" stroke={PITCH.outline} strokeWidth={px(1)} />
              <text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central" fontSize={px(10)} fontWeight={800} fontFamily="Poppins, sans-serif" fill={PITCH.outline}>
                {tag.text}
              </text>
            </g>
          );
        })}
    </svg>
  );
}
