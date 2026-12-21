import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { identifyHash, identifySignup, initAnalytics, track } from './analytics';
import { completeDay, createSignup, fetchProgress } from './api';
import { TOTAL_DAYS } from './config';
import { DayCompleteScreen } from './DayCompleteScreen';
import { PathScreen } from './PathScreen';
import {
  FairVote,
  LocalPlayer,
  Utm,
  applyServerCompletions,
  clearTestStorage,
  completionsOf,
  dayProgress,
  getAccessToken,
  getLocalPlayer,
  getSignupId,
  getStoredUtm,
  loadProgress,
  markDayComplete,
  markHopShown,
  recordAnswer,
  recordDayVisit,
  recordFairVote,
  setAccessToken,
  setLocalPlayer,
  setSignupId,
  storeUtmIfFirst,
} from './progress';
import { momentsForDay } from './moments';
import { Schedule, scheduleFor, unlockAtFor } from './schedule';
import { Story } from './story';
import { StoryAnswer, StoryPuzzleScreen } from './StoryPuzzleScreen';
import { dayScore } from './share';
import { SignupScreen } from './SignupScreen';
import { Column, Screen } from './ui';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
const TOKEN = /^[0-9a-f]{64}$/;

/** Local and preview builds only: ?preview_day=0..8 opens that day straight away. */
const previewAllowed = () =>
  process.env.NODE_ENV !== 'production' || process.env.REACT_APP_TACTIC_QUIZ_PREVIEW === 'true';

/**
 * Whether this page load clears this browser's quiz progress: always in a
 * local development build (npm start), and with ?reset=1 where previews are
 * allowed. A production build (NODE_ENV 'production') only with ?reset=1 on a
 * preview deploy that turned previews on, never on its own.
 */
export function shouldResetOnLoad(nodeEnv: string | undefined, preview: boolean, resetParam: boolean): boolean {
  return nodeEnv === 'development' || (preview && resetParam);
}

/**
 * Reads the link's access key (?k=, from the person's own email) and UTM
 * tags, stores them, then takes them (and any old ?u=) off the address bar so
 * a copied link never carries them.
 */
let taken: { previewDay: number | null; visitUtm: Utm } | null = null;

/** Tests only: forget this load's URL reading, as a new page load would. */
export function newPageLoadForTests() {
  taken = null;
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
  // The person's key from their email link: this browser keeps the first
  // key it was given (its own signup's, or the first link's).
  const k = url.searchParams.get('k');
  if (k && TOKEN.test(k) && !getAccessToken()) setAccessToken(k);
  url.searchParams.delete('k');
  // Old links may carry a row id (?u=). It is ignored.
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

type Phase = { kind: 'loading' } | { kind: 'signup' } | { kind: 'quiz' };
type View = 'path' | 'puzzle' | 'done';

const hoursBetween = (from: number, to: number) => Math.round(((to - from) / 3600000) * 10) / 10;

export default function TacticQuizPage() {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [token, setToken] = useState<string | null>(null);
  const [localPlayer, setLocalPlayerState] = useState<LocalPlayer | null>(null);
  const [progress, setProgress] = useState(loadProgress);
  const [view, setView] = useState<View>('path');
  const [previewDay, setPreviewDay] = useState<number | null>(null);
  // The server's clock minus this browser's, once known.
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  // The day the score screen is for (it stays put if the next day opens).
  const [doneDay, setDoneDay] = useState(1);
  // The days the server has recorded for this person (null: not heard yet).
  const [serverDone, setServerDone] = useState<Record<number, number> | null>(null);

  // Reads this person's days from the server, sends any day finished here
  // that it hasn't recorded (in order), and takes the server's times and clock.
  // False when the server couldn't be reached.
  const loadServer = useCallback(async (key: string): Promise<boolean> => {
    const server = await fetchProgress(key).catch(() => null);
    if (!server) return false;
    setOffset(server.clockOffset);
    setNow(Date.now());
    if (server.signupHash && !getSignupId()) identifyHash(server.signupHash);
    const local = completionsOf(loadProgress());
    let merged = { ...server.completions };
    for (let d = 1; d <= TOTAL_DAYS && local[d] != null; d++) {
      if (merged[d] != null) continue;
      const at = await completeDay(key, d).catch(() => null);
      // Refused (too early on the server's clock) or offline: tried again later.
      if (at == null) break;
      merged = { ...merged, [d]: at };
    }
    setProgress(applyServerCompletions(merged));
    setServerDone(merged);
    return true;
  }, []);

  useEffect(() => {
    document.title = 'Tactical IQ test | BravoBall';
    const { previewDay: pd, visitUtm } = takeUrlParams();
    const id = getSignupId();
    const key = getAccessToken();
    const player = getLocalPlayer();
    setToken(key);
    setLocalPlayerState(player);
    setProgress(loadProgress());
    initAnalytics(getStoredUtm(), visitUtm, id);
    if (pd != null) {
      setPreviewDay(pd);
      setPhase(pd < 1 ? { kind: 'signup' } : { kind: 'quiz' });
      return;
    }
    if (!key && !player) {
      setPhase({ kind: 'signup' });
      return;
    }
    if (!key) {
      setPhase({ kind: 'quiz' });
      return;
    }
    // With a key, wait for the server's record (days finished on another
    // device, its clock) before showing a day, up to 4 seconds; then play
    // from what this browser knows.
    let cancelled = false;
    const show = () => {
      if (cancelled) return;
      setNow(Date.now());
      setPhase({ kind: 'quiz' });
    };
    const fallback = setTimeout(show, 4000);
    loadServer(key)
      .catch((err) => console.error("Could not load this player's days", err))
      .finally(() => {
        clearTimeout(fallback);
        show();
      });
    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, [loadServer]);

  const done = useMemo(() => completionsOf(progress), [progress]);
  const sched: Schedule = useMemo(() => {
    if (previewDay != null) {
      return previewDay > TOTAL_DAYS
        ? { kind: 'ended', day: TOTAL_DAYS }
        : { kind: 'play', day: Math.max(1, previewDay) };
    }
    return scheduleFor(done, now + offset);
  }, [previewDay, done, now, offset]);
  const day = sched.day;
  // When the next day opens on this browser's clock (the countdown's target).
  const unlockAt = sched.kind === 'wait' ? sched.unlockAt - offset : null;

  // The countdown ticks while the next day is closed; at zero the day opens.
  useEffect(() => {
    if (sched.kind !== 'wait') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sched.kind]);

  const signedUp = !!token || localPlayer === 'exists';

  // Until the server has every day finished here (it opens the next day and
  // times the email), try again every 30 seconds and when the browser comes
  // back online or into view.
  const needsSync =
    !!token &&
    previewDay == null &&
    phase.kind === 'quiz' &&
    (serverDone == null || Object.keys(done).some((d) => serverDone[Number(d)] == null));
  useEffect(() => {
    if (!needsSync || !token) return;
    const run = () => {
      loadServer(token).catch(() => undefined);
    };
    const t = setInterval(run, 30000);
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', run);
      window.removeEventListener('focus', run);
    };
  }, [needsSync, token, loadServer]);

  // Visits: once per day per browser, with how many hours after the day
  // opened (the return measure); and a look while the next day is closed.
  const seenWait = useRef<number | null>(null);
  useEffect(() => {
    if (phase.kind === 'signup') track('signup_page_view', {});
    if (phase.kind !== 'quiz') return;
    if (sched.kind === 'play') {
      const visit = recordDayVisit(sched.day);
      if (visit.firstToday) {
        const opened = previewDay == null ? unlockAtFor(done, sched.day) : null;
        track('day_visit', {
          day: sched.day,
          is_return: visit.isReturn,
          first_day: visit.firstDay,
          hours_since_unlock: opened ? hoursBetween(opened, Date.now() + offset) : null,
        });
      }
    }
    if (sched.kind === 'wait' && seenWait.current !== sched.day) {
      seenWait.current = sched.day;
      track('countdown_view', {
        day: sched.day + 1,
        hours_left: hoursBetween(Date.now() + offset, sched.unlockAt),
      });
    }
    // Only when the phase or the day changes, not on every countdown tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.kind, sched.kind, sched.day]);

  // The day being played, or just finished (its last answer is still on screen).
  const moments = useMemo(() => momentsForDay(day), [day]);
  const today = dayProgress(progress, day);
  const hop = view === 'path' && !!today.completedAt && !today.hopShown;

  const handleSignup = useCallback(
    async (input: { email: string; position: string; isThirteenOrOlder: boolean }) => {
      const result = await createSignup({ ...input, utm: getStoredUtm() });
      if (result.status === 'created') {
        setSignupId(result.id);
        setAccessToken(result.token);
        setToken(result.token);
        // Learn the server's clock now, so the countdown is right on this device.
        loadServer(result.token).catch(() => undefined);
        // PostHog only ever gets the hash of the row id (identify registers
        // it as signup_hash on this and every later event).
        await identifySignup(result.id);
        track('signup', { position: input.position });
      } else {
        // Already joined, or a test copy: the same reply, and they play here.
        setLocalPlayer(result.status);
        setLocalPlayerState(result.status);
      }
      return result.status;
    },
    [loadServer],
  );

  const startPlaying = useCallback(() => {
    setView('path');
    setPhase({ kind: 'quiz' });
  }, []);

  const handleAnswer = useCallback(
    (story: Story, index: number, answer: StoryAnswer) => {
      const before = dayProgress(loadProgress(), day);
      if (before.answers[story.id]) return; // the first answer counts
      let next = recordAnswer(day, story.id, {
        optionId: answer.optionId,
        correct: answer.correct,
        ms: answer.ms,
      });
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
      // "Finish day" is tapped afterwards. The server records it too: that
      // opens the next day for this person 24 hours later and times the email.
      const all = momentsForDay(day);
      if (!before.completedAt && all.every((m) => dayProgress(next, day).answers[m.id])) {
        next = markDayComplete(day, new Date(Date.now() + offset));
        track('day_complete', {
          day,
          score: dayScore(next, day),
          out_of: all.length,
        });
        if (token && previewDay == null) {
          completeDay(token, day)
            .then((at) => {
              if (at == null) return; // retried until recorded (see needsSync)
              setProgress(applyServerCompletions({ [day]: at }));
              setServerDone((prev) => ({ ...(prev ?? {}), [day]: at }));
            })
            .catch((err) => console.error('Could not record the finished day', err));
        }
      }
      setProgress(next);
    },
    [day, offset, token, previewDay],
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
    [day],
  );

  const showDone = useCallback(() => {
    setDoneDay(day);
    setView('done');
  }, [day]);

  if (phase.kind === 'loading') return <Shell />;

  if (phase.kind === 'signup') {
    return (
      <Shell>
        <SignupScreen onSubmit={handleSignup} onStart={startPlaying} />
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
          unlockAt={unlockAt}
          nextSoon={sched.kind === 'soon'}
          now={now}
          onHopDone={() => {
            setProgress(markHopShown(day));
            showDone();
          }}
          onStart={() => {
            track('quiz_start', {
              day,
              resumed: Object.keys(today.answers).length > 0,
            });
            setView('puzzle');
          }}
          onShowDone={showDone}
        />
      )}
      {view === 'puzzle' && (
        <StoryPuzzleScreen
          day={day}
          stories={moments}
          progress={today}
          onAnswer={handleAnswer}
          onWatch={(p) =>
            track('watch_real_play_tap', {
              day,
              puzzle_id: p.id,
              answered: !!today.answers[p.id],
            })
          }
          onFairVote={handleFairVote}
          onClose={() => setView('path')}
          onFinish={() => setView('path')}
        />
      )}
      {view === 'done' && (
        <DayCompleteScreen
          day={doneDay}
          progress={progress}
          signedUp={signedUp}
          unlockAt={sched.kind === 'wait' && sched.day === doneDay ? unlockAt : null}
          nextSoon={sched.kind === 'soon' && sched.day === doneDay}
          nextOpen={sched.kind === 'play' && sched.day === doneDay + 1}
          now={now}
          onShare={(method, score) => track('share_tap', { day: doneDay, score, method })}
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
