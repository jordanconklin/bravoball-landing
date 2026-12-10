import React, { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { AnimatePresence, motion } from 'framer-motion';
import { TOTAL_DAYS } from './config';
import { POSITIONS, SOURCE_NOTE, momentsForDay } from './moments';
import { Progress, dayProgress, streak, totalAnswered, totalCorrect } from './progress';
import { countdownText } from './schedule';
import { C, ChunkyButton, IconLink, ProgressFill, ProgressTrack } from './ui';

interface Props {
  day: number;
  progress: Progress;
  /** Play Bravo's hop from today's level to the next one. */
  hop: boolean;
  /** When the next day opens (this browser's clock), while it is closed. */
  unlockAt: number | null;
  /** The next day has no moments yet. */
  nextSoon: boolean;
  now: number;
  onHopDone: () => void;
  onStart: () => void;
  onShowDone: () => void;
}

const NODE_GAP = 128;
const TOP_SPACE = 150;
const BOTTOM_SPACE = 160;
const XS = [50, 66, 38, 62, 36, 60, 46];
const TROPHY_X = 50;
const PATH_HEIGHT = TOP_SPACE + (TOTAL_DAYS - 1) * NODE_GAP + BOTTOM_SPACE;

const nodeY = (i: number) => PATH_HEIGHT - BOTTOM_SPACE - i * NODE_GAP;
/** Spot i on the path: 0..6 are days 1..7, 7 is the trophy. */
const spot = (i: number) => (i >= TOTAL_DAYS ? { x: TROPHY_X, y: TOP_SPACE - 80 } : { x: XS[i % XS.length], y: nodeY(i) });

type NodeState = 'done' | 'today' | 'locked' | 'soon';

export function PathScreen({ day, progress, hop, unlockAt, nextSoon, now, onHopDone, onStart, onShowDone }: Props) {
  const today = dayProgress(progress, day);
  const todayDone = !!today.completedAt;
  const started = Object.keys(today.answers).length > 0;
  const [lockedTip, setLockedTip] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const todayReady = momentsForDay(day).length > 0;
  const stateOf = (d: number): NodeState => {
    const p = dayProgress(progress, d);
    if (p.completedAt) return 'done';
    if (momentsForDay(d).length === 0) return 'soon';
    if (d === day) return 'today';
    // Each person's days open one at a time, so none is ever missed.
    return 'locked';
  };

  // Bravo stands on today's level, or on the next one once today is done.
  const bravoAt = todayDone ? day : day - 1;
  const bravoFrom = hop ? day - 1 : bravoAt;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = spot(bravoAt).y - el.clientHeight * 0.55;
    el.scrollTop = Math.max(0, target);
  }, [bravoAt]);

  useEffect(() => {
    if (!lockedTip) return;
    const t = setTimeout(() => setLockedTip(false), 2400);
    return () => clearTimeout(t);
  }, [lockedTip]);

  const answered = totalAnswered(progress);
  const total = Array.from({ length: TOTAL_DAYS }, (_, i) => momentsForDay(i + 1).length).reduce((a, b) => a + b, 0);

  // The trail: gold up to Bravo, dotted after.
  const points = Array.from({ length: TOTAL_DAYS + 1 }, (_, i) => spot(i));
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const my = (a.y + b.y) / 2;
    return `M ${a.x} ${a.y} C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  };

  return (
    <Wrap>
      <TopCard>
        <HeaderRow>
          <IconLink href="/" aria-label="BravoBall home">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 12H5M11 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            </svg>
          </IconLink>
          <div style={{ minWidth: 0 }}>
            <Kicker>TACTICAL IQ</Kicker>
            <PathTitle>Test week</PathTitle>
          </div>
          <Pills>
            <Pill aria-label={`${totalCorrect(progress)} best moves`}>
              <span aria-hidden="true">⭐</span> {totalCorrect(progress)}
            </Pill>
            <Pill aria-label={`${streak(progress, day)} day streak`}>
              <span aria-hidden="true">🔥</span> {streak(progress, day)}
            </Pill>
          </Pills>
        </HeaderRow>
        <Chips role="tablist" aria-label="Paths">
          <Chip active role="tab" aria-selected="true">
            ALL
          </Chip>
          {POSITIONS.map((p) => (
            <Chip
              key={p.code}
              role="tab"
              aria-selected="false"
              aria-label={`${p.label} path, locked`}
              data-testid={`locked-path-${p.code}`}
              onClick={() => setLockedTip(true)}
            >
              <LockIcon /> {p.code}
            </Chip>
          ))}
        </Chips>
        <ProgressRow>
          <ProgressTrack>
            <ProgressFill value={answered / total} />
          </ProgressTrack>
          <Plays>
            {answered} / {total} plays
          </Plays>
        </ProgressRow>
        <AnimatePresence>
          {lockedTip && (
            <Toast initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              Position paths are locked for this test. Everyone plays the same path.
            </Toast>
          )}
        </AnimatePresence>
      </TopCard>

      <Field ref={scrollRef} data-testid="path">
        <FieldInner style={{ height: PATH_HEIGHT }}>
          <svg width="100%" height={PATH_HEIGHT} viewBox={`0 0 100 ${PATH_HEIGHT}`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
            {points.slice(0, -1).map((a, i) => {
              const gold = i < bravoAt && !!dayProgress(progress, i + 1).completedAt;
              return (
                <path
                  key={i}
                  d={seg(a, points[i + 1])}
                  fill="none"
                  stroke={gold ? C.yellow : 'rgba(255,255,255,0.85)'}
                  strokeWidth={gold ? 10 : 9}
                  strokeDasharray={gold ? undefined : '0.1 18'}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>

          <Trophy style={{ left: `${TROPHY_X}%`, top: spot(TOTAL_DAYS).y }} aria-label="Finish">
            🏆
          </Trophy>

          {Array.from({ length: TOTAL_DAYS }, (_, i) => {
            const d = i + 1;
            const state = stateOf(d);
            const { x, y } = spot(i);
            const answers = momentsForDay(d).map(({ id }) => dayProgress(progress, d).answers[id]);
            const signLeft = x > 50;
            return (
              <React.Fragment key={d}>
                <Node style={{ left: `${x}%`, top: y }} state={state} data-testid={`level-${d}`} aria-label={`Day ${d}, ${state}`}>
                  {state === 'done' && <span aria-hidden="true">✓</span>}
                  {(state === 'locked' || state === 'soon') && <LockIcon size={22} />}
                </Node>
                <Sign style={{ top: y - 26, ...(signLeft ? { right: `${100 - x + 17}%` } : { left: `${x + 17}%` }) }}>
                  <div>DAY {d}</div>
                  <SignDots>
                    {answers.map((a, j) => (
                      <i key={j} style={{ background: !a ? 'rgba(255,255,255,0.35)' : a.correct ? '#7CFF6B' : '#FF6B6B' }} />
                    ))}
                  </SignDots>
                  {state === 'locked' && d === day + 1 && unlockAt != null && (
                    <SignNote data-testid="sign-countdown">OPENS IN {countdownText(unlockAt, now)}</SignNote>
                  )}
                  {state === 'locked' && d === day + 1 && unlockAt == null && !nextSoon && <SignNote>Next</SignNote>}
                  {state === 'soon' && <SignNote>Coming soon</SignNote>}
                </Sign>
              </React.Fragment>
            );
          })}

          <Bravo
            src="/bravo.PNG"
            alt="Bravo"
            data-testid="bravo"
            initial={{ left: `${spot(bravoFrom).x}%`, top: spot(bravoFrom).y - 62 }}
            animate={
              hop
                ? {
                    left: [`${spot(bravoFrom).x}%`, `${(spot(bravoFrom).x + spot(bravoAt).x) / 2}%`, `${spot(bravoAt).x}%`],
                    top: [spot(bravoFrom).y - 62, (spot(bravoFrom).y + spot(bravoAt).y) / 2 - 140, spot(bravoAt).y - 62],
                    rotate: [0, -12, 0],
                  }
                : { left: `${spot(bravoAt).x}%`, top: spot(bravoAt).y - 62 }
            }
            transition={hop ? { duration: 1.1, delay: 0.5, ease: 'easeInOut' } : { duration: 0 }}
            onAnimationComplete={() => {
              if (hop) setTimeout(onHopDone, 600);
            }}
          />
          {hop && (
            <Confetti
              style={{ left: `${spot(bravoAt).x}%`, top: spot(bravoAt).y - 40 }}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: [0, 1, 0], scale: [0.4, 1.4, 1.8] }}
              transition={{ duration: 1, delay: 1.5 }}
              aria-hidden="true"
            >
              🎉
            </Confetti>
          )}
          <FieldNote>{SOURCE_NOTE}</FieldNote>
        </FieldInner>
      </Field>

      <BottomBar>
        {todayDone && day < TOTAL_DAYS && (
          <NextLine data-testid="path-countdown">
            {unlockAt != null ? (
              <>
                Day {day + 1} opens in <strong>{countdownText(unlockAt, now)}</strong>
              </>
            ) : nextSoon ? (
              <>Day {day + 1} is coming soon</>
            ) : null}
          </NextLine>
        )}
        {todayDone ? (
          <ChunkyButton tone="green" onClick={onShowDone} data-testid="path-cta">
            {day < TOTAL_DAYS ? `Day ${day} done. See your score` : 'See your final score'}
          </ChunkyButton>
        ) : !todayReady ? (
          <ChunkyButton tone="green" disabled data-testid="path-cta">
            Day {day} plays are coming soon
          </ChunkyButton>
        ) : (
          <ChunkyButton tone="green" onClick={onStart} data-testid="path-cta">
            {started ? `Keep going: Day ${day}` : `Start Day ${day}`}
          </ChunkyButton>
        )}
      </BottomBar>
    </Wrap>
  );
}

function LockIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" strokeWidth="2.4" fill="none" />
    </svg>
  );
}

const Wrap = styled.div`
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
`;

const TopCard = styled.div`
  position: relative;
  z-index: 3;
  background: #fff;
  border-radius: 0 0 28px 28px;
  box-shadow: 0 6px 0 rgba(0, 0, 0, 0.06);
  padding: 14px 16px 14px;
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const Kicker = styled.div`
  color: ${C.textSecondary};
  font-weight: 700;
  font-size: 0.78rem;
  letter-spacing: 0.18em;
`;

const PathTitle = styled.h1`
  margin: 0;
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.1;
`;

const Pills = styled.div`
  margin-left: auto;
  display: flex;
  gap: 8px;
`;

const Pill = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 999px;
  background: ${C.surface};
  border: 2px solid ${C.border};
  font-weight: 800;
  font-size: 1rem;
`;

const Chips = styled.div`
  display: flex;
  gap: 8px;
  overflow-x: auto;
  margin: 14px -16px 0;
  padding: 2px 16px 8px;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
`;

const Chip = styled.button<{ active?: boolean }>`
  font-family: inherit;
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 9px 14px;
  border-radius: 14px;
  font-weight: 800;
  font-size: 0.95rem;
  cursor: pointer;
  border: 2px solid ${({ active }) => (active ? C.yellowEdge : C.border)};
  background: ${({ active }) => (active ? C.yellow : C.surface)};
  color: ${({ active }) => (active ? '#fff' : '#A9A9B3')};
  box-shadow: 0 4px 0 ${({ active }) => (active ? C.yellowEdge : C.border)};
`;

const ProgressRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
`;

const Plays = styled.div`
  font-weight: 800;
  white-space: nowrap;
`;

const Toast = styled(motion.div)`
  position: absolute;
  left: 16px;
  right: 16px;
  top: calc(100% + 8px);
  background: ${C.text};
  color: #fff;
  padding: 10px 14px;
  border-radius: 14px;
  font-weight: 600;
  font-size: 0.9rem;
  text-align: center;
`;

const Field = styled.div`
  flex: 1;
  overflow-y: auto;
  margin-top: -28px;
  background: repeating-linear-gradient(180deg, #7fd14e 0 64px, #76c946 64px 128px);
`;

const FieldInner = styled.div`
  position: relative;
  margin: 0 18px;
  border-left: 3px solid rgba(255, 255, 255, 0.7);
  border-right: 3px solid rgba(255, 255, 255, 0.7);
`;

const Node = styled.div<{ state: NodeState }>`
  position: absolute;
  transform: translate(-50%, -50%);
  width: 92px;
  height: 64px;
  border-radius: 22px;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 1.6rem;
  color: #fff;
  background: ${({ state }) =>
    state === 'done' ? '#F9CC53' : state === 'today' ? '#FFE08A' : state === 'soon' ? 'rgba(235,240,235,0.45)' : 'rgba(235,240,235,0.75)'};
  box-shadow: 0 12px 0
    ${({ state }) => (state === 'done' || state === 'today' ? '#8B5E2B' : '#9C8F84')};
  color: ${({ state }) => (state === 'locked' || state === 'soon' ? '#9AA3AE' : '#fff')};
  ${({ state }) => (state === 'today' ? 'outline: 4px solid rgba(255,255,255,0.8); outline-offset: 6px;' : '')}
`;

const Sign = styled.div`
  position: absolute;
  padding: 6px 12px 8px;
  border-radius: 10px;
  background: #b07a45;
  box-shadow: 0 4px 0 #7a5230;
  color: #fff;
  font-weight: 800;
  font-size: 0.8rem;
  letter-spacing: 0.12em;
  text-align: center;
`;

const SignDots = styled.div`
  display: flex;
  gap: 4px;
  justify-content: center;
  margin-top: 4px;
  i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: block;
  }
`;

const SignNote = styled.div`
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  margin-top: 2px;
  opacity: 0.9;
`;

const Trophy = styled.div`
  position: absolute;
  transform: translate(-50%, -50%);
  font-size: 3.2rem;
  filter: drop-shadow(0 6px 0 rgba(0, 0, 0, 0.15));
`;

const Bravo = styled(motion.img)`
  position: absolute;
  width: 84px;
  height: 84px;
  margin-left: -42px;
  margin-top: -20px;
  z-index: 2;
  pointer-events: none;
  filter: drop-shadow(0 6px 2px rgba(0, 0, 0, 0.2));
`;

const Confetti = styled(motion.div)`
  position: absolute;
  font-size: 3rem;
  transform: translate(-50%, -50%);
  z-index: 3;
  pointer-events: none;
`;

const FieldNote = styled.p`
  position: absolute;
  bottom: 8px;
  left: 12px;
  right: 12px;
  margin: 0;
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.92);
  text-align: center;
  line-height: 1.4;
`;

const NextLine = styled.div`
  text-align: center;
  font-weight: 700;
  color: ${C.textSecondary};
  margin: 0 0 10px;
  &:empty {
    display: none;
  }
  strong {
    color: ${C.greenText};
    font-variant-numeric: tabular-nums;
  }
`;

const BottomBar = styled.div`
  position: relative;
  z-index: 3;
  background: #fff;
  border-radius: 28px 28px 0 0;
  padding: 16px 22px calc(18px + env(safe-area-inset-bottom));
  box-shadow: 0 -6px 0 rgba(0, 0, 0, 0.05);
`;
