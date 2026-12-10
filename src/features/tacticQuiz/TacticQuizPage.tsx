import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from '@emotion/styled';
import { identifySignup, initAnalytics, track } from './analytics';
import { createSignup, fetchStartDate } from './api';
import { TOTAL_DAYS } from './config';
import { Phase, phaseFor, testDateString } from './dayclock';
import { DayCompleteScreen } from './DayCompleteScreen';
import { PathScreen } from './PathScreen';
import {
  FairVote,
  Utm,
  clearTestStorage,
  dayProgress,
  getSignupId,
  getStoredUtm,
  loadProgress,
  markDayComplete,
  markHopShown,
  recordAnswer,
  recordDayVisit,
  recordFairVote,
  setSignupId,
  storeUtmIfFirst,
  totalCorrect,
} from './progress';
import { momentsForDay } from './moments';
import { Story } from './story';
import { StoryAnswer, StoryPuzzleScreen } from './StoryPuzzleScreen';
import { dayScore } from './share';
import { SignupScreen } from './SignupScreen';
import { C, Column, Screen } from './ui';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

/** Local and preview builds only: ?preview_day=0..8 skips the start switch. */
const previewAllowed = () =>
  process.env.NODE_ENV !== 'production' || process.env.REACT_APP_TACTIC_QUIZ_PREVIEW === 'true';

/**
 * Reads the link's UTM tags, stores them, then takes them (and any old ?u=)
 * off the address bar so a copied link never carries them.
 */
let taken: { previewDay: number | null; visitUtm: Utm } | null = null;

/**
 * Whether this page load clears this browser's quiz progress: always in a
 * local development build (npm start), and with ?reset=1 where previews are
 * allowed. A production build (NODE_ENV 'production') only with ?reset=1 on a
 * preview deploy that turned previews on, never on its own.
 */
/** Tests only: forget this load's URL reading, as a new page load would. */
export function newPageLoadForTests() {
  taken = null;
}

export function shouldResetOnLoad(nodeEnv: string | undefined, preview: boolean, resetParam: boolean): boolean {
  return nodeEnv === 'development' || (preview && resetParam);
}

function takeUrlParams(): { previewDay: number | null; visitUtm: Utm } {
  // Once per page load (StrictMode runs effects twice in development).
  if (taken) return taken;
  const url = new URL(window.location.href);
  // Local development builds start this browser over on every load; local
  // and preview builds also do with ?reset=1. Production never does.
  const resetParam = url.searchParams.get('reset') === '1';
  if (shouldResetOnLoad(process.env.NODE_ENV, previewAllowed(), resetParam)) clearTestStorage();
  if (previewAllowed() && resetParam) url.searchParams.delete('reset');
  const utm: Utm = {};
  for (const k of UTM_KEYS) {
    const v = url.searchParams.get(k);
    if (v) utm[k] = v.slice(0, 100);
    url.searchParams.delete(k);
  }
  storeUtmIfFirst(utm);
  // Old links may carry a row id (?u=). It is ignored: a forwarded link must
  // not tie a new browser to the sender's signup. Only signing up here does.
  url.searchParams.delete('u');
  let previewDay: number | null = null;
  if (previewAllowed()) {
    const raw = url.searchParams.get('preview_day');
    if (raw != null && /^\d{1,2}$/.test(raw)) previewDay = Number(raw);
  }
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  taken = { previewDay, visitUtm: utm };
  return taken;
}

function previewPhase(day: number): Phase {
  if (day < 1) return { kind: 'signup' };
  if (day > TOTAL_DAYS) return { kind: 'ended' };
  return { kind: 'quiz', day };
}

type Loaded = Phase | { kind: 'loading' } | { kind: 'error' };
type View = 'path' | 'puzzle' | 'done';

export default function TacticQuizPage() {
  const [phase, setPhase] = useState<Loaded>({ kind: 'loading' });
  const [signupId, setSignupIdState] = useState<string | null>(null);
  const [progress, setProgress] = useState(loadProgress);
  const [view, setView] = useState<View>('path');

  useEffect(() => {
    document.title = 'Tactical IQ test | BravoBall';
    const { previewDay, visitUtm } = takeUrlParams();
    const id = getSignupId();
    setSignupIdState(id);
    setProgress(loadProgress());
    initAnalytics(getStoredUtm(), visitUtm, id);
    if (previewDay != null) {
      setPhase(previewPhase(previewDay));
      return;
    }
    let cancelled = false;
    fetchStartDate()
      .then((start) => !cancelled && setPhase(phaseFor(start, testDateString())))
      .catch((err) => {
        console.error('Could not load the test start date', err);
        if (!cancelled) setPhase({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const day = phase.kind === 'quiz' ? phase.day : 0;

  useEffect(() => {
    if (phase.kind === 'signup') track('signup_page_view', {});
    if (phase.kind === 'quiz') {
      const visit = recordDayVisit(phase.day);
      if (visit.firstToday) {
        track('day_visit', { day: phase.day, is_return: visit.isReturn, first_day: visit.firstDay });
      }
    }
  }, [phase]);

  const moments = useMemo(() => (day ? momentsForDay(day) : []), [day]);
  const today = dayProgress(progress, day);
  const hop = view === 'path' && !!today.completedAt && !today.hopShown;

  const handleSignup = useCallback(
    async (input: { email: string; position: string; isThirteenOrOlder: boolean }) => {
      const result = await createSignup({ ...input, utm: getStoredUtm() });
      if (result.status === 'created') {
        setSignupId(result.id);
        setSignupIdState(result.id);
        // PostHog only ever gets the hash of the row id (identify registers
        // it as signup_hash on this and every later event).
        await identifySignup(result.id);
        track('signup', { position: input.position });
      }
      return result.status;
    },
    []
  );

  const handleAnswer = useCallback(
    (story: Story, index: number, answer: StoryAnswer) => {
      const before = dayProgress(loadProgress(), day);
      if (before.answers[story.id]) return; // the first answer counts
      let next = recordAnswer(day, story.id, { optionId: answer.optionId, correct: answer.correct, ms: answer.ms });
      track('puzzle_answered', {
        day,
        puzzle_id: story.id,
        puzzle_index: index + 1,
        role: story.role,
        option_id: answer.optionId,
        shade: answer.shade,
        correct: answer.correct,
        time_ms: answer.ms,
      });
      // The day counts as finished on its last answer, whether or not
      // "Finish day" is tapped afterwards.
      const all = momentsForDay(day);
      if (!before.completedAt && all.every((m) => dayProgress(next, day).answers[m.id])) {
        next = markDayComplete(day);
        track('day_complete', { day, score: dayScore(next, day), out_of: all.length });
      }
      setProgress(next);
    },
    [day]
  );

  // "Was this fair?": optional, one vote per moment per browser, changeable.
  // Identity is PostHog's usual (signup_hash only, never the raw id).
  const handleFairVote = useCallback(
    (story: Story, vote: FairVote) => {
      const { progress: next, changed, previous } = recordFairVote(day, story.id, vote);
      if (!changed) return;
      const answer = dayProgress(next, day).answers[story.id];
      track('puzzle_fair_vote', {
        day,
        puzzle_id: story.id,
        vote,
        correct: answer ? answer.correct : null,
        changed: previous != null,
      });
      setProgress(next);
    },
    [day]
  );

  const handleFinish = useCallback(() => setView('path'), []);

  if (phase.kind === 'loading') return <Shell />;

  if (phase.kind === 'error') {
    return (
      <Shell>
        <Center>
          <img src="/bravo.PNG" alt="Bravo" width={110} height={110} />
          <h1>Bravo dropped the ball</h1>
          <p>We could not load the test. Refresh the page to try again.</p>
        </Center>
      </Shell>
    );
  }

  if (phase.kind === 'signup') {
    return (
      <Shell>
        <SignupScreen onSubmit={handleSignup} />
      </Shell>
    );
  }

  if (phase.kind === 'ended') {
    return (
      <Shell>
        <Center data-testid="test-ended">
          <img src="/bravo.PNG" alt="Bravo" width={110} height={110} />
          <h1>The test week is over</h1>
          <p>
            Thanks for playing! You made {totalCorrect(progress)} pro moves. Keep training with BravoBall in the app.
          </p>
          <a href="/">Get the BravoBall app</a>
        </Center>
      </Shell>
    );
  }

  return (
    <Shell>
      {view === 'path' && (
        <PathScreen
          day={day}
          progress={progress}
          hop={hop}
          onHopDone={() => {
            setProgress(markHopShown(day));
            setView('done');
          }}
          onStart={() => {
            track('quiz_start', { day, resumed: Object.keys(today.answers).length > 0 });
            setView('puzzle');
          }}
          onShowDone={() => setView('done')}
        />
      )}
      {view === 'puzzle' && (
        <StoryPuzzleScreen
          day={day}
          stories={moments}
          progress={today}
          onAnswer={handleAnswer}
          onWatch={(p) => track('watch_real_play_tap', { day, puzzle_id: p.id, answered: !!today.answers[p.id] })}
          onFairVote={handleFairVote}
          onClose={() => setView('path')}
          onFinish={handleFinish}
        />
      )}
      {view === 'done' && (
        <DayCompleteScreen
          day={day}
          progress={progress}
          signedUp={!!signupId}
          onShare={(method, score) => track('share_tap', { day, score, method })}
          onBack={() => setView('path')}
        />
      )}
    </Shell>
  );
}

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <Screen>
      <Column>{children}</Column>
    </Screen>
  );
}

const Center = styled.div`
  margin: 16vh 24px 0;
  text-align: center;
  h1 {
    font-size: 1.8rem;
    margin: 14px 0 8px;
  }
  p {
    color: #55555f;
    font-size: 1.05rem;
    line-height: 1.5;
  }
  a {
    color: ${C.greenText};
    font-weight: 700;
  }
`;
