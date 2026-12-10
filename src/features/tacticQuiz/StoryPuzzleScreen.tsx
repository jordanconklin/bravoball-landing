import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { motion } from 'framer-motion';
import { watchUrl } from './moments';
import { storyViewBox } from './camera';
import { lerpView, PITCH, ViewBox } from './pitchArt';
import { AnswerRecord, DayProgress, FairVote } from './progress';
import { BEAT_FADE_IN, Shade, Story, StoryModel } from './story';
import { StoryPitch } from './StoryPitch';
import { C, ChunkyButton, IconButton, ProgressFill, ProgressTrack } from './ui';

const LETTERS = 'ABCD';
/** Card width / height. */
const ASPECT = 4 / 3;
const OPTIONS_DRAW = 0.45;
const RUN_UP = 0.45; // still frame before the run-in moves, as in the app
const REVEAL_LEAD = 0.35; // the camera glides to the reveal before it plays
const KEY_GLIDE = 0.6;
const STEP_GLIDE = 0.35;

const SHADE: Record<Shade, { dot: string; tint: string; edge: string; text: string }> = {
  green: { dot: '#34C759', tint: '#E8F7EC', edge: '#34C759', text: '#1F8A3B' },
  yellow: { dot: '#F7C531', tint: '#FFF8E6', edge: '#F3D27A', text: '#9A6B00' },
  red: { dot: '#FF453A', tint: '#FFECEB', edge: '#F59A94', text: '#C9302C' },
};
const STOCK_BRAVO: Record<Shade, string> = {
  green: "That's what they played!",
  yellow: 'Good option!',
  red: 'Risky one this time',
};

export type StoryAnswer = AnswerRecord & { shade: Shade };

interface Props {
  day: number;
  stories: Story[];
  progress: DayProgress;
  onAnswer: (story: Story, index: number, answer: StoryAnswer) => void;
  onWatch: (story: Story) => void;
  /** "Was this fair?" (optional; never blocks moving on). */
  onFairVote: (story: Story, vote: FairVote) => void;
  onClose: () => void;
  onFinish: () => void;
}

export function StoryPuzzleScreen({ day, stories, progress, onAnswer, onWatch, onFairVote, onClose, onFinish }: Props) {
  const firstOpen = useMemo(() => {
    const i = stories.findIndex((s) => !progress.answers[s.id]);
    return i === -1 ? stories.length - 1 : i;
    // Only on open: later answers move the index themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [index, setIndex] = useState(firstOpen);
  const story = stories[index];
  const done = stories.filter((s) => progress.answers[s.id]).length;
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    topRef.current?.scrollIntoView?.({ block: 'start' });
  }, [index]);

  return (
    <Wrap ref={topRef}>
      <Header>
        <IconButton aria-label="Back to the path" onClick={onClose}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </IconButton>
        <Badge aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M7 3h10v3h3v2a5 5 0 0 1-4.6 5A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.6 13 5 5 0 0 1 4 8V6h3V3zm0 5H6a3 3 0 0 0 1 2.2V8zm10 0v2.2A3 3 0 0 0 18 8h-1z" fill="#fff" />
          </svg>
        </Badge>
        <HeaderText>
          <Eyebrow>
            Day {day} · {story.role}
          </Eyebrow>
          <Title>{story.title}</Title>
        </HeaderText>
      </Header>
      <ProgressRow>
        <ProgressTrack>
          <ProgressFill value={done / stories.length} />
        </ProgressTrack>
        <Count>
          {index + 1} / {stories.length}
        </Count>
      </ProgressRow>
      <MomentPlayer
        key={story.id}
        story={story}
        index={index}
        isLast={index === stories.length - 1}
        saved={progress.answers[story.id] as StoryAnswer | undefined}
        onAnswer={onAnswer}
        onWatch={onWatch}
        vote={progress.votes?.[story.id] ?? null}
        onFairVote={onFairVote}
        onNext={() => (index === stories.length - 1 ? onFinish() : setIndex(index + 1))}
      />
    </Wrap>
  );
}

interface PlayerProps {
  story: Story;
  index: number;
  isLast: boolean;
  saved?: StoryAnswer;
  onAnswer: Props['onAnswer'];
  onWatch: Props['onWatch'];
  vote: FairVote | null;
  onFairVote: Props['onFairVote'];
  onNext: () => void;
}

function MomentPlayer({ story, index, isLast, saved, onAnswer, onWatch, vote, onFairVote, onNext }: PlayerProps) {
  const model = useMemo(() => new StoryModel(story), [story]);
  const [chosenId, setChosenId] = useState<string | null>(saved?.optionId ?? null);
  // The reveal plays once the pick is in and the run-in has finished.
  const [revealing, setRevealing] = useState(!!saved);
  const runInWall = model.runInClock.wallDuration;
  const revealWall = model.revealClock.wallDuration;
  // Question wall time: a short run-up, the run-in, then the options drawing in.
  const questionEnd = RUN_UP + runInWall + OPTIONS_DRAW;
  // A saved answer opens on the reveal's last frame.
  const [wall, setWall] = useState(saved ? revealWall : 0);
  const wallRef = useRef(wall);
  wallRef.current = wall;
  const [lead, setLead] = useState(1);
  const leadRef = useRef(1);
  const [playing, setPlaying] = useState(!saved);
  const [stepTarget, setStepTarget] = useState<number | null>(null);
  const [pulse, setPulse] = useState(0);
  const optionsShownAt = useRef<number | null>(null);
  const answered = useRef(!!saved);
  const pendingReveal = useRef(false);
  const glide = useRef<{ from: number; to: number; start: number } | null>(null);
  // The drawing's box in pixels (the card inside its bottom edge): the
  // camera lays the pitch out in pixels, like the app.
  const [box, setBox] = useState({ w: 340, h: 255 });
  const width = box.w;
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 340;
      const h = el.clientHeight || Math.round(w / ASPECT);
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const startReveal = () => {
    pendingReveal.current = false;
    glide.current = null;
    leadRef.current = 0;
    setLead(0);
    setStepTarget(null);
    setRevealing(true);
    setWall(0);
    setPlaying(true);
  };

  // One animation loop: plays the run-in or reveal, the lead glide, step glides and the pulse.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPulse((p) => (p + dt / 1.4) % 1);
      const g = glide.current;
      if (leadRef.current < 1) {
        // The reveal's clock waits while the camera glides in.
        leadRef.current = Math.min(1, leadRef.current + dt / REVEAL_LEAD);
        setLead(leadRef.current);
      } else if (g) {
        const k = Math.min(1, (now - g.start) / (STEP_GLIDE * 1000));
        setWall(g.from + (g.to - g.from) * (k * k * (3 - 2 * k)));
        if (k >= 1) glide.current = null;
      } else if (playing) {
        const end = revealing ? revealWall : questionEnd;
        const next = wallRef.current + dt;
        if (next >= end) {
          setWall(end);
          setPlaying(false);
          // A pick made while the run-in was still playing waits for it.
          if (!revealing && pendingReveal.current) startReveal();
        } else {
          setWall(next);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // startReveal only sets state and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, revealing, revealWall, questionEnd]);

  const clock = revealing ? model.revealClock : model.runInClock;
  const pitchWall = revealing ? wall : Math.min(Math.max(0, wall - RUN_UP), runInWall);
  const t = clock.storyAt(pitchWall);
  const optionsIn = revealing ? 0 : Math.max(0, Math.min(1, (wall - RUN_UP - runInWall) / OPTIONS_DRAW));
  if (optionsIn >= 1 && optionsShownAt.current == null) optionsShownAt.current = performance.now();

  // Camera.
  // The app's camera (camera.ts): dots kept out from under the replay
  // button, the step caption and (new moments) the step pager, and never
  // half cut off by an edge.
  const questionView = useMemo(() => storyViewBox(model, 'q', box.w, box.h), [model, box]);
  const revealViews = useMemo(() => {
    const n = model.revealKeys()?.length ?? 1;
    return Array.from({ length: n }, (_, i) => storyViewBox(model, i, box.w, box.h));
  }, [model, box]);
  let view: ViewBox = questionView;
  if (revealing) {
    const key = model.revealKeyAt(t);
    if (lead < 1) view = lerpView(questionView, revealViews[0], lead);
    else if (key === 0) view = revealViews[0];
    else {
      const keyWall = model.revealClock.wallAt(model.revealKeys()![key].at);
      view = lerpView(revealViews[key - 1], revealViews[key], Math.min(1, Math.max(0, (wall - keyWall) / KEY_GLIDE)));
    }
  }

  // Steps, as the app's _goToStep: the run-in's last step is the frozen
  // question with its options; a reveal step lands just after its beats come
  // in, mid-pause on a pause, and the last one on the end frame.
  const steps = revealing ? model.revealSteps : model.runInSteps;
  const step = stepTarget ?? StoryModel.stepAt(steps, t);
  const caption = model.stepTextAt(t, revealing);
  const goToStep = (i: number) => {
    if (!steps.length) return;
    i = Math.max(0, Math.min(steps.length - 1, i));
    const st = steps[i];
    let target: number;
    if (revealing) {
      const c = model.revealClock;
      const pause = story.reveal.beats.find((b) => b.type === 'pause' && Math.abs(b.at - st) < 1e-6);
      target = c.wallAt(st);
      if (i === steps.length - 1) target = c.wallDuration;
      else if (pause) target += (pause.until - pause.at) / 2;
      else target += BEAT_FADE_IN;
      target = Math.min(c.wallDuration, Math.max(0, target));
    } else {
      target = i === steps.length - 1 ? questionEnd : RUN_UP + model.runInClock.wallAt(st);
      // A pick waiting on the run-in plays now (the run-in was stopped).
      if (pendingReveal.current) {
        startReveal();
        return;
      }
    }
    setPlaying(false);
    leadRef.current = 1;
    setLead(1);
    setStepTarget(i);
    glide.current = { from: wall, to: target, start: performance.now() };
  };
  const stepBack = () => {
    let i = step;
    // Part way past a step while playing: back to its start first.
    if (stepTarget == null && t > steps[i] + 0.05) i += 1;
    goToStep(i - 1);
  };
  const replay = () => {
    glide.current = null;
    setStepTarget(null);
    setWall(0);
    setPlaying(true);
  };

  const choose = (optionId: string) => {
    // One answer per moment, even on a double tap.
    if (answered.current) return;
    answered.current = true;
    // Thinking time, from when the options appeared.
    const ms = optionsShownAt.current == null ? 0 : Math.round(performance.now() - optionsShownAt.current);
    const option = story.options.find((o) => o.id === optionId)!;
    setChosenId(optionId);
    onAnswer(story, index, { optionId, correct: optionId === story.answer, ms, shade: option.shade });
    if (playing && !glide.current && wall < questionEnd) pendingReveal.current = true;
    else startReveal();
  };

  const chosen = story.options.find((o) => o.id === chosenId);
  const shade = chosen?.shade;
  const bravoLine = shade ? story.bravo[shade] || STOCK_BRAVO[shade] : story.question;

  return (
    <>
      <BravoRow>
        <BravoImg src="/bravo.PNG" alt="Bravo" />
        <Bubble data-testid="bravo-bubble" style={{ color: shade ? SHADE[shade].text : C.text }}>
          {shade && (
            <span aria-hidden="true" style={{ marginRight: 6 }}>
              {shade === 'green' ? '✅' : '💡'}
            </span>
          )}
          {bravoLine}
        </Bubble>
      </BravoRow>

      <PitchCard ref={cardRef} data-testid="story-pitch">
        <StoryPitch
          model={model}
          wall={pitchWall}
          revealing={revealing}
          view={view}
          widthPx={width}
          optionsIn={optionsIn}
          chosenId={chosenId}
          pulse={pulse}
        />
        <Hud>
          <RoundGlass aria-label="Replay" onClick={replay} data-testid="replay">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="#fff" />
            </svg>
          </RoundGlass>
          {!revealing && optionsIn >= 1 && !caption && (
            <Glass>
              <svg width="10" height="12" viewBox="0 0 12 14" aria-hidden="true">
                <rect x="1" y="1" width="3.4" height="12" rx="1" fill="#fff" />
                <rect x="7.6" y="1" width="3.4" height="12" rx="1" fill="#fff" />
              </svg>
              PAUSED
            </Glass>
          )}
          {caption && <Glass data-testid="step-caption">{caption}</Glass>}
        </Hud>
        {steps.length > 1 && (
          <StepPill>
            <button aria-label="Previous step" onClick={stepBack}>
              ‹
            </button>
            {steps.map((_, i) => (
              <i key={i} aria-label={`Step ${i + 1} of ${steps.length}`} style={{ opacity: i === step ? 1 : 0.4 }} />
            ))}
            <button aria-label="Next step" onClick={() => goToStep(step + 1)}>
              ›
            </button>
          </StepPill>
        )}
      </PitchCard>

      {chosenId == null ? (
        <div>
          <Hint>Play is paused. Pick your move.</Hint>
          <Options>
            {story.options.map((o, i) => (
              <OptionButton key={o.id} onClick={() => choose(o.id)} data-testid={`option-${o.id}`}>
                <Letter>{LETTERS[i]}</Letter>
                <span>{o.label}</span>
                <Icon aria-hidden="true">{o.icon === 'shot' ? '⚽' : o.icon === 'hold' ? '✋' : o.icon === 'carry' ? '🏃' : '↗'}</Icon>
              </OptionButton>
            ))}
          </Options>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          <Grades>
            {story.options.map((o, i) => {
              const sh = SHADE[o.shade];
              const tags = [o.id === story.answer ? 'What the pro did' : '', o.id === chosenId ? 'Your pick' : ''].filter(Boolean);
              return (
                <Grade
                  key={o.id}
                  data-testid={`grade-${o.id}`}
                  style={{ background: sh.tint, borderColor: sh.edge, borderWidth: o.id === chosenId ? 3 : 2 }}
                >
                  <GradeDot style={{ background: sh.dot }}>{LETTERS[i]}</GradeDot>
                  <div>
                    <GradeLabel>
                      {o.label}
                      {tags.length > 0 && <GradeTag style={{ color: SHADE[o.id === story.answer ? 'green' : o.shade].text }}>{tags.join(' · ')}</GradeTag>}
                    </GradeLabel>
                    <GradeWhy>{o.why}</GradeWhy>
                  </div>
                </Grade>
              );
            })}
          </Grades>
          <Lesson>
            <span aria-hidden="true">💡</span> {story.lesson}
          </Lesson>
          <Why>{story.explanation}</Why>
          <RealPlay>{story.realPlay}</RealPlay>
          <FairRow data-testid="fair-vote">
            <FairQuestion>{vote ? 'Thanks for the vote!' : 'Was this fair?'}</FairQuestion>
            {(['up', 'down'] as const).map((v) => (
              <FairButton
                key={v}
                type="button"
                aria-label={v === 'up' ? 'Fair' : 'Not fair'}
                aria-pressed={vote === v}
                data-testid={`fair-${v}`}
                onClick={() => onFairVote(story, v)}
                style={vote === v ? { borderColor: v === 'up' ? C.green : C.red, background: v === 'up' ? '#EEF9E2' : '#FFECEB' } : undefined}
              >
                <span aria-hidden="true">{v === 'up' ? '👍' : '👎'}</span>
              </FairButton>
            ))}
          </FairRow>
          <Buttons>
            <WatchLink href={watchUrl(story)} target="_blank" rel="noopener noreferrer" onClick={() => onWatch(story)} data-testid="watch-real-play">
              <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <circle cx="13" cy="13" r="12" fill={C.red} />
                <path d="M10.5 8.5l7 4.5-7 4.5z" fill="#fff" />
              </svg>
              Watch the real play
            </WatchLink>
            <ChunkyButton tone="yellow" onClick={onNext} data-testid="next-puzzle">
              {isLast ? 'Finish day' : 'Next puzzle'}
            </ChunkyButton>
          </Buttons>
          <ClipNote>
            {['The clip starts just before this moment.', story.source.videoAttacksLeft ? 'You attack right to left in it.' : '']
              .join(' ')
              .trim()}
          </ClipNote>
        </motion.div>
      )}
    </>
  );
}

const Wrap = styled.div`
  padding: 14px 18px 28px;
  display: flex;
  flex-direction: column;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const Badge = styled.div`
  width: 50px;
  height: 50px;
  flex: none;
  border-radius: 14px;
  background: #1fa38a;
  box-shadow: 0 4px 0 #157a67;
  display: grid;
  place-items: center;
`;

const HeaderText = styled.div`
  min-width: 0;
`;

const Eyebrow = styled.div`
  color: ${C.textSecondary};
  font-weight: 600;
  font-size: 0.9rem;
`;

const Title = styled.h1`
  margin: 0;
  font-size: 1.35rem;
  line-height: 1.2;
  font-weight: 700;
`;

const ProgressRow = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 14px 0 10px;
`;

const Count = styled.div`
  font-weight: 800;
  font-size: 1.1rem;
  white-space: nowrap;
`;

const BravoRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 4px 0 12px;
`;

const BravoImg = styled.img`
  width: 58px;
  height: 58px;
  flex: none;
`;

const Bubble = styled.div`
  position: relative;
  flex: 1;
  padding: 10px 14px;
  border-radius: 18px;
  border: 2px solid ${C.border};
  box-shadow: 0 4px 0 ${C.border};
  font-weight: 700;
  font-size: 1rem;
  line-height: 1.35;
  background: #fff;
  &::before {
    content: '';
    position: absolute;
    left: -9px;
    top: 50%;
    width: 14px;
    height: 14px;
    background: #fff;
    border-left: 2px solid ${C.border};
    border-bottom: 2px solid ${C.border};
    transform: translateY(-50%) rotate(45deg);
  }
`;

const PitchCard = styled.div`
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 22px;
  overflow: hidden;
  border-bottom: 10px solid ${C.bark};
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.18);
  background: ${PITCH.grassDark};
`;

// Placed as the app's (the camera keeps dots out from under the top 42 px).
const Hud = styled.div`
  position: absolute;
  top: 6px;
  left: 6px;
  right: 6px;
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  button {
    pointer-events: auto;
  }
`;

const RoundGlass = styled.button`
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 50%;
  border: none;
  background: rgba(18, 52, 20, 0.85);
  display: grid;
  place-items: center;
  cursor: pointer;
`;

const Glass = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(18, 52, 20, 0.85);
  color: #fff;
  font-weight: 800;
  font-size: 0.85rem;
  letter-spacing: 0.02em;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
`;

// The app's step pager: 32 px buttons, 14 px a dot, 6 px in from the corner
// (camera.ts stepPillSize).
const StepPill = styled.div`
  position: absolute;
  right: 6px;
  bottom: 6px;
  display: flex;
  align-items: center;
  padding: 0 4px;
  height: 32px;
  border-radius: 16px;
  background: rgba(18, 52, 20, 0.85);
  button {
    width: 32px;
    height: 32px;
    border: none;
    background: none;
    color: #fff;
    font-size: 1.4rem;
    line-height: 1;
    cursor: pointer;
  }
  i {
    width: 8px;
    height: 8px;
    margin: 0 3px;
    border-radius: 50%;
    background: #fff;
    display: block;
  }
`;

const Hint = styled.p`
  margin: 14px 6px 10px;
  color: ${C.textSecondary};
  font-weight: 600;
`;

const Options = styled.div`
  display: grid;
  gap: 10px;
`;

const OptionButton = styled.button`
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  text-align: left;
  font-size: 1.05rem;
  font-weight: 700;
  color: ${C.text};
  padding: 12px 16px;
  border-radius: 18px;
  border: 2px solid ${C.border};
  background: ${C.surface};
  box-shadow: 0 4px 0 ${C.border};
  cursor: pointer;
  &:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 ${C.border};
  }
  &:focus-visible {
    outline: 3px solid ${C.blue};
    outline-offset: 2px;
  }
`;

const Letter = styled.span`
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  border: 2.5px solid ${C.text};
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.95rem;
`;

const Icon = styled.span`
  margin-left: auto;
  flex: none;
  color: #9a9aa5;
  font-size: 1.1rem;
`;

const Grades = styled.div`
  display: grid;
  gap: 8px;
  margin-top: 14px;
`;

const Grade = styled.div`
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 10px 12px;
  border-radius: 16px;
  border-style: solid;
`;

const GradeDot = styled.span`
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 50%;
  color: #fff;
  font-weight: 800;
  display: grid;
  place-items: center;
`;

const GradeLabel = styled.div`
  font-weight: 700;
  font-size: 1rem;
  line-height: 1.25;
`;

const GradeTag = styled.span`
  margin-left: 8px;
  font-size: 0.8rem;
  font-weight: 700;
`;

const GradeWhy = styled.div`
  color: #6b6b75;
  font-weight: 600;
  font-size: 0.88rem;
  line-height: 1.3;
  margin-top: 2px;
`;

const Lesson = styled.p`
  margin: 14px 0 0;
  font-weight: 800;
  font-size: 1.05rem;
`;

const Why = styled.p`
  margin: 6px 0 0;
  line-height: 1.5;
  color: #55555f;
`;

const RealPlay = styled.p`
  margin: 10px 0 0;
  padding: 10px 14px;
  border-radius: 14px;
  background: #fff8e1;
  line-height: 1.45;
  font-size: 0.95rem;
`;

const FairRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
`;

const FairQuestion = styled.span`
  flex: 1;
  font-weight: 700;
  font-size: 0.95rem;
  color: ${C.textSecondary};
`;

const FairButton = styled.button`
  width: 52px;
  height: 44px;
  border-radius: 14px;
  border: 2px solid ${C.border};
  background: ${C.surface};
  font-size: 1.25rem;
  cursor: pointer;
  box-shadow: 0 3px 0 ${C.border};
  &:active {
    transform: translateY(2px);
    box-shadow: 0 1px 0 ${C.border};
  }
`;

const Buttons = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 16px;
`;

const WatchLink = styled.a`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-weight: 700;
  font-size: 0.98rem;
  color: ${C.text};
  text-decoration: none;
  border-radius: 18px;
  padding: 12px 10px;
  border: 2px solid ${C.border};
  background: ${C.surface};
  box-shadow: 0 5px 0 ${C.border};
`;

const ClipNote = styled.p`
  margin: 12px 0 0;
  text-align: center;
  color: ${C.textSecondary};
  font-size: 0.82rem;
  font-weight: 600;
`;
