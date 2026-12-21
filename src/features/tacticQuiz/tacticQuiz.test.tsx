import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { scrubProps } from './analytics';
import { isLiveHost, PUZZLES_PER_DAY, TOTAL_DAYS } from './config';
import { countdownText, lastDayDone, scheduleFor, UNLOCK_MS } from './schedule';
import { CAPTION_STRIP, QUESTION_HUD, questionView, Rect, revealView, solve, stepPillSize, viewBoxFor } from './camera';
import { ViewBox } from './pitchArt';
import { ALL_MOMENTS, momentsForDay, watchUrl } from './moments';
import { PathScreen } from './PathScreen';
import { getSignupId, loadProgress, markDayComplete, recordAnswer, recordDayVisit, streak } from './progress';
import { shareText } from './share';
import { SignupScreen } from './SignupScreen';
import { StoryClock, StoryModel, Track } from './story';
import { StoryPuzzleScreen } from './StoryPuzzleScreen';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { findBanned } = require('../../../scripts/tactic-quiz/bannedNames');

const here = __dirname;
const read = (p: string) => fs.readFileSync(path.join(here, p), 'utf8');
const featureSources = () =>
  fs
    .readdirSync(here)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ f, text: read(f) }));

beforeAll(() => {
  if (!window.requestAnimationFrame) {
    Object.assign(window, {
      requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16),
      cancelAnimationFrame: (id: number) => clearTimeout(id),
    });
  }
});
beforeEach(() => window.localStorage.clear());

describe('key moments data', () => {
  test('every moment has 4 options, one answer, and the answer is the green one', () => {
    expect(ALL_MOMENTS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ALL_MOMENTS.map((s) => s.id)).size).toBe(ALL_MOMENTS.length);
    for (const s of ALL_MOMENTS) {
      expect(s.options).toHaveLength(4);
      const answer = s.options.find((o) => o.id === s.answer);
      expect(answer?.shade).toBe('green');
    }
  });

  test('days take 5 moments each, in order; a day without all 5 is empty (coming soon)', () => {
    expect(TOTAL_DAYS).toBe(7);
    expect(PUZZLES_PER_DAY).toBe(5);
    const n = ALL_MOMENTS.length;
    for (let d = 1; d <= TOTAL_DAYS; d++) {
      expect(momentsForDay(d)).toHaveLength(d * PUZZLES_PER_DAY <= n ? PUZZLES_PER_DAY : 0);
    }
    // 22 moments: day 5 would have 2, so it stays coming soon.
    expect(momentsForDay(5, ALL_MOMENTS.slice(0, 22).concat(ALL_MOMENTS.slice(0, 0)))).toEqual([]);
    expect(momentsForDay(1)[0]).toBe(ALL_MOMENTS[0]);
    expect(momentsForDay(2)[0]).toBe(ALL_MOMENTS[5]);
    expect(momentsForDay(0)).toEqual([]);
    expect(momentsForDay(8)).toEqual([]);
    // Today's data: 31 moments, so days 1 to 6 play and day 7 is coming soon.
    expect(n).toBe(31);
    expect(momentsForDay(6)).toHaveLength(5);
    expect(momentsForDay(7)).toEqual([]);
  });

  test('no team, player or data-provider names anywhere in the quiz', () => {
    const texts = [read('data/key-moments.json'), ...featureSources().map((s) => s.text)];
    for (const text of texts) expect(findBanned(text)).toEqual([]);
  });

  test('author notes and measurement logs are not shipped', () => {
    const data = read('data/key-moments.json');
    for (const field of ['"picked"', '"handFixes"', '"estWhy"', '"clip"']) expect(data).not.toContain(field);
  });

  test('player-facing copy has no em or en dashes', () => {
    const dash = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
    expect(dash.test(read('data/key-moments.json'))).toBe(false);
    for (const { f, text } of featureSources()) expect({ f, dash: dash.test(text) }).toEqual({ f, dash: false });
    expect(dash.test(fs.readFileSync(path.join(here, '../../../api/_lib/tacticQuizEmail.js'), 'utf8'))).toBe(false);
  });

  test('watch link opens the video where the app opens it (clipFrom)', () => {
    const s = ALL_MOMENTS[0];
    const url = new URL(watchUrl(s));
    expect(url.searchParams.get('t')).toBe(String(Math.floor(s.source.clipFrom)));
    expect(url.searchParams.get('v')).toBeTruthy();
  });
});

describe('story engine (port of the app)', () => {
  test('a track passes through its keys; an authored one starts and ends at rest', () => {
    const tr = new Track(
      [
        [0, 0, 0],
        [1, 10, 0],
        [2, 10, 10],
      ],
      false
    );
    expect(tr.at(0)).toEqual([0, 0]);
    expect(tr.at(1)[0]).toBeCloseTo(10);
    expect(tr.at(2)).toEqual([10, 10]);
    expect(tr.velocity(0.0001)[0]).toBeCloseTo(0, 1);
    expect(tr.at(5)).toEqual([10, 10]);
  });

  test('slow motion and pauses stretch wall time; story and wall time round-trip', () => {
    const c = new StoryClock(0, 4, [[1, 2, 0.5]], [{ at: 3, length: 0.5 }]);
    expect(c.wallDuration).toBeCloseTo(1 + 2 + 1 + 0.5 + 1);
    expect(c.storyAt(c.wallAt(2.5))).toBeCloseTo(2.5);
    expect(c.storyAt(4.2)).toBeCloseTo(3); // inside the pause
  });

  test('every moment starts where its players stand, and every day plays through', () => {
    for (const s of ALL_MOMENTS) {
      const m = new StoryModel(s);
      for (const p of s.players) {
        const at = m.playerAt(p.id, 0);
        expect(Math.hypot(at[0] - p.x, at[1] - p.y)).toBeLessThan(0.15);
      }
      expect(m.revealClock.wallDuration).toBeGreaterThan(0);
      for (let w = 0; w <= m.revealClock.wallDuration; w += 0.25) {
        const b = m.ballAt(m.revealClock.storyAt(w));
        expect(Number.isFinite(b[0]) && Number.isFinite(b[1])).toBe(true);
      }
    }
  });
});

describe('camera (port of the app: caption clear, edge fit, pager clear)', () => {
  // The pitch card's drawing box (the page's 18 px side padding off): a
  // small phone (iPhone SE, 375 px), the smallest phone (320 px) and the
  // 480 px desktop column. 4:3, as the card.
  const SIZES = [
    { name: 'small phone (375 px)', w: 339, h: 254 },
    { name: 'smallest phone (320 px)', w: 284, h: 213 },
    { name: 'desktop', w: 444, h: 333 },
  ];
  const onScreen = (v: ViewBox, w: number, p: [number, number]) => {
    const scale = w / v.w;
    return { x: (p[1] - v.x) * scale, y: (105 - p[0] - v.y) * scale, r: Math.max(5, 1.55 * Math.sqrt(scale * 4)), scale };
  };
  // As the app's story_layout_test: the dot's nearest point to the rect is
  // at least a dot's radius away.
  const under = (v: ViewBox, w: number, p: [number, number], rect: Rect) => {
    const s = onScreen(v, w, p);
    const cx = Math.min(Math.max(s.x, rect.left), rect.right);
    const cy = Math.min(Math.max(s.y, rect.top), rect.bottom);
    return Math.hypot(cx - s.x, cy - s.y) < s.r;
  };
  // The app's "half cut off by the edge": the centre within a radius of an edge.
  const halfCut = (v: ViewBox, w: number, h: number, p: [number, number]) => {
    const { x, y, r } = onScreen(v, w, p);
    const cut = (c: number, max: number) => (c > -r + 0.5 && c < r - 0.5) || (c > max - r + 0.5 && c < max + r - 0.5);
    return (cut(x, w) && y > -r && y < h + r) || (cut(y, h) && x > -r && x < w + r);
  };

  test.each(SIZES)('all 31 moments, $name: no dot under the HUD, the caption or the pager, none cut off', ({ w, h }) => {
    expect(ALL_MOMENTS).toHaveLength(31);
    const problems: string[] = [];
    ALL_MOMENTS.forEach((story, n) => {
      const m = new StoryModel(story);
      const players = story.players.map((p) => p.id);
      // The question: clear of the replay button and pause tag (or the
      // caption strip), and whole.
      const qv = viewBoxFor(w, h, questionView(m));
      const hud = m.hasStepText(false) ? CAPTION_STRIP : QUESTION_HUD;
      for (const id of players) {
        const at = m.playerAt(id, 0);
        if (under(qv, w, at, hud)) problems.push(`${story.id} question: ${id} under the HUD`);
        if (halfCut(qv, w, h, at)) problems.push(`${story.id} question: ${id} cut off`);
      }
      // The reveal: through each camera key's part, clear of the caption
      // strip (with captions) and the pager (new moments).
      const keys = m.revealKeys()?.length ?? 1;
      const pager = stepPillSize(m.revealSteps.length);
      const corner: Rect = { left: w - pager.w - 6, top: h - pager.h - 6, right: w - 6, bottom: h - 6 };
      const views = Array.from({ length: keys }, (_, i) => viewBoxFor(w, h, revealView(m, i)));
      views.forEach((rv, i) => {
        for (const at of m.revealClearPoints(i)) {
          if (m.hasStepText(true) && under(rv, w, at, CAPTION_STRIP)) problems.push(`${story.id} reveal ${i}: a dot under the caption`);
          if (m.revealPagerClear && under(rv, w, at, corner)) problems.push(`${story.id} reveal ${i}: a dot under the pager`);
        }
      });
      // Whole where the reveal starts and where it rests.
      for (const id of players) {
        if (halfCut(views[0], w, h, m.playerAt(id, 0))) problems.push(`${story.id} reveal start: ${id} cut off`);
        if (halfCut(views[keys - 1], w, h, m.playerAt(id, story.reveal.end))) problems.push(`${story.id} reveal end: ${id} cut off`);
      }
      // The app's first ten opt out of the pager rule; every new one is in.
      expect(m.revealPagerClear).toBe(n >= 10);
    });
    expect(Array.from(new Set(problems))).toEqual([]);
  });

  test('the drawing box maps back to the app geometry (pixels and metres agree)', () => {
    const m = new StoryModel(ALL_MOMENTS[0]);
    const g = solve(339, 254, questionView(m));
    const v = g.viewBox();
    for (const p of ALL_MOMENTS[0].players) {
      const at = m.playerAt(p.id, 0);
      const [x, y] = g.toScreen(at);
      const s = onScreen(v, 339, at);
      expect(Math.abs(s.x - x)).toBeLessThan(1e-6);
      expect(Math.abs(s.y - y)).toBeLessThan(1e-6);
    }
  });
});

describe('rolling days (each person on their own clock)', () => {
  const H = 3600 * 1000;
  const T = Date.parse('2026-12-14T12:00:00Z');
  test('day 1 at once; each next day 24 hours after the day before was finished; then the end', () => {
    expect(scheduleFor({}, T)).toEqual({ kind: 'play', day: 1 });
    // Day 1 finished at T: day 2 opens at T + 24 h.
    expect(scheduleFor({ 1: T }, T + 23 * H)).toEqual({ kind: 'wait', day: 1, unlockAt: T + UNLOCK_MS });
    expect(scheduleFor({ 1: T }, T + 24 * H)).toEqual({ kind: 'play', day: 2 });
    // Coming back days later: still the next day, not one per calendar day.
    expect(scheduleFor({ 1: T }, T + 100 * H)).toEqual({ kind: 'play', day: 2 });
    // A gap: only days finished in order count.
    expect(lastDayDone({ 1: T, 3: T })).toBe(1);
    // The next day without its moments: coming soon.
    expect(scheduleFor({ 1: T }, T + 30 * H, 7, (d) => d < 2)).toEqual({ kind: 'soon', day: 1 });
    // All 7 done: the end.
    const all = Object.fromEntries(Array.from({ length: 7 }, (_, k) => [k + 1, T + k * 30 * H]));
    expect(scheduleFor(all, T + 400 * H, 7, () => true)).toEqual({ kind: 'ended', day: 7 });
    // With today's 31 moments, day 7 is coming soon after day 6.
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [k + 1, T + k * 30 * H]));
    expect(scheduleFor(six, T + 400 * H)).toEqual({ kind: 'soon', day: 6 });
  });

  test('server times are read in UTC whatever the browser\'s zone (with or without a zone mark)', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { parseServerTime } = jest.requireActual('./api');
    const utc = Date.UTC(2026, 11, 10, 6, 58, 19, 475);
    expect(parseServerTime('2026-12-10T06:58:19.475+00:00')).toBe(utc);
    expect(parseServerTime('2026-12-10T06:58:19.475Z')).toBe(utc);
    expect(parseServerTime('2026-12-10T06:58:19.475')).toBe(utc);
    expect(parseServerTime('2026-12-10T01:58:19.475-05:00')).toBe(utc);
  });

  test('the countdown reads hours:minutes:seconds and stops at zero', () => {
    expect(countdownText(T + 5 * H + 4 * 60 * 1000 + 9000, T)).toBe('5:04:09');
    expect(countdownText(T + UNLOCK_MS, T)).toBe('24:00:00');
    expect(countdownText(T - 1000, T)).toBe('0:00:00');
  });

  test('no host is live unless the live host is set (previews never write)', () => {
    expect(isLiveHost('www.example.com')).toBe(false);
  });
});

describe('progress and analytics', () => {
  test('the first answer counts and streaks count finished days', () => {
    recordAnswer(1, 'x', { optionId: 'a', correct: true, ms: 10 });
    recordAnswer(1, 'x', { optionId: 'b', correct: false, ms: 20 });
    expect(loadProgress()['1'].answers.x.optionId).toBe('a');
    markDayComplete(1);
    markDayComplete(2);
    expect(streak(loadProgress(), 2)).toBe(2);
    expect(streak(loadProgress(), 4)).toBe(0);
  });

  test('with storage blocked, answers still add up for the visit', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('blocked');
      },
    });
    try {
      recordAnswer(3, 'a', { optionId: 'a', correct: true, ms: 1 });
      recordAnswer(3, 'b', { optionId: 'b', correct: false, ms: 1 });
      expect(Object.keys(loadProgress()['3'].answers)).toEqual(['a', 'b']);
    } finally {
      Object.defineProperty(window, 'localStorage', real);
    }
  });

  test('a visit on a later day is a return visit', () => {
    expect(recordDayVisit(1)).toEqual({ firstToday: true, isReturn: false, firstDay: 1 });
    expect(recordDayVisit(1).firstToday).toBe(false);
    expect(recordDayVisit(2)).toEqual({ firstToday: true, isReturn: true, firstDay: 1 });
  });

  test('analytics props never carry an email', () => {
    expect(scrubProps({ email: 'a@b.co', day: 1, note: 'ok' })).toEqual({ day: 1, note: 'ok' });
  });

  test('share text has the score and a clean link, nothing personal', () => {
    momentsForDay(1).forEach((s, i) => recordAnswer(1, s.id, { optionId: 'a', correct: i < 3, ms: 1 }));
    const text = shareText(loadProgress(), 1, 'https://example.test/tactic-2d-quiz');
    expect(text).toContain('Day 1: 3/5');
    expect(text).toContain('🟩🟩🟩🟥🟥');
    expect(text).not.toContain('@');
    expect(text.split('\n').pop()).toBe('https://example.test/tactic-2d-quiz');
  });
});

describe('analytics never sees the raw row id', () => {
  const RAW = 'AbCdEf12-3456-4789-8abc-def012345678';
  const HASH = createHash('sha256').update(RAW.toLowerCase()).digest('hex');

  test('identify, every event and every property carry only the hash', async () => {
    const calls: unknown[] = [];
    let sanitize: ((p: Record<string, unknown>) => Record<string, unknown>) | undefined;
    const fake = {
      init: (_k: string, opts: { sanitize_properties: typeof sanitize }) => {
        sanitize = opts.sanitize_properties;
      },
      register: (p: unknown) => calls.push(['register', p]),
      register_for_session: (p: unknown) => calls.push(['register_for_session', p]),
      identify: (id: unknown) => calls.push(['identify', id]),
      capture: (e: unknown, p: unknown) => calls.push(['capture', e, p]),
    };
    const env = { ...process.env };
    process.env.REACT_APP_POSTHOG_WEB_QUIZ_KEY = 'phc_test';
    process.env.REACT_APP_TACTIC_QUIZ_LIVE_HOST = window.location.hostname;
    let a: typeof import('./analytics') | undefined;
    jest.isolateModules(() => {
      jest.doMock('posthog-js', () => ({ __esModule: true, default: fake }));
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      a = require('./analytics');
    });
    const analytics = a!;
    // A returning signed-up browser, then a new signup, then events, one of
    // which (wrongly) passes the raw id: it is dropped.
    analytics.initAnalytics({ utm_source: 'email' }, { utm_content: 'day2' }, RAW);
    await analytics.identifySignup(RAW);
    analytics.track('signup', { position: 'CM', signup_id: RAW });
    analytics.track('puzzle_answered', { day: 1, puzzle_id: 'km32', note: `row ${RAW}` });
    const urlProps = sanitize!({ $current_url: `https://x.test/tactic-2d-quiz?u=${RAW}`, signup_id: RAW, day: 1 });
    process.env = env;

    const sent = JSON.stringify([calls, urlProps]).toLowerCase();
    expect(calls.length).toBeGreaterThan(0);
    expect(sent).not.toContain(RAW.toLowerCase());
    expect(calls).toContainEqual(['identify', HASH]);
    expect(calls).toContainEqual(['register', { signup_hash: HASH, signed_up: true }]);
    expect(calls).toContainEqual(['capture', 'signup', { position: 'CM' }]);
    expect(urlProps).toEqual({ $current_url: 'https://x.test/tactic-2d-quiz', day: 1 });
  });

  test('real posthog-js: PostHog keeps its own ids, the raw row id never goes out', async () => {
    const env = { ...process.env };
    process.env.REACT_APP_POSTHOG_WEB_QUIZ_KEY = 'phc_test_local';
    process.env.REACT_APP_TACTIC_QUIZ_LIVE_HOST = window.location.hostname;
    let a: typeof import('./analytics') | undefined;
    let ph: { set_config: (c: object) => void; register: (p: object) => void } | undefined;
    jest.isolateModules(() => {
      jest.dontMock('posthog-js');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      a = require('./analytics');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      ph = require('posthog-js').default;
    });
    const analytics = a!;
    const posthog = ph!;
    const events: { event: string; properties: Record<string, unknown> }[] = [];
    try {
      analytics.initAnalytics({ utm_source: 'email' }, {}, null);
      // Catch each event as it would go out (after sanitize_properties), and
      // send nothing.
      posthog.set_config({
        before_send: (ev: { event: string; properties: Record<string, unknown> } | null) => {
          if (ev) events.push(ev);
          return null;
        },
      });
      // An anonymous visitor first: the day-2 return metric needs distinct_id.
      analytics.track('day_visit', { day: 1, is_return: false, first_day: 1 });
      // Then a signup, and something that slips the raw id past the page's
      // own props (straight into PostHog): the last guard drops it.
      await analytics.identifySignup(RAW);
      posthog.register({ leaked: RAW, leaked_url: `https://x.test/?u=${RAW.toLowerCase()}` });
      analytics.track('signup', { position: 'CM', signup_id: RAW });
      analytics.track('day_visit', { day: 2, is_return: true, first_day: 1 });
    } finally {
      process.env = env;
    }
    const custom = events.filter((e) => ['day_visit', 'signup'].includes(e.event));
    expect(custom.map((e) => e.event)).toEqual(['day_visit', 'signup', 'day_visit']);
    const uuid = /^[0-9a-f-]{36}$/i;
    for (const e of custom) {
      for (const prop of ['distinct_id', '$device_id', '$session_id', '$window_id']) {
        expect(typeof e.properties[prop]).toBe('string');
      }
    }
    // Anonymous: PostHog's own uuid. After signup: the hash.
    expect(custom[0].properties.distinct_id).toMatch(uuid);
    expect(custom[1].properties.distinct_id).toBe(HASH);
    expect(custom[2].properties.distinct_id).toBe(HASH);
    expect(custom[2].properties.signup_hash).toBe(HASH);
    expect(custom[2].properties.leaked).toBeUndefined();
    expect(custom[2].properties.leaked_url).toBeUndefined();
    expect(JSON.stringify(events).toLowerCase()).not.toContain(RAW.toLowerCase());
  });

  test('the hash matches Postgres encode(sha256(id::text::bytea), hex)', async () => {
    const { hashSignupId } = jest.requireActual('./analytics') as typeof import('./analytics');
    expect(await hashSignupId(RAW)).toBe(HASH);
    expect(HASH).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('screens', () => {
  test('signup is refused without the 13+ box, then sent with it', async () => {
    const onSubmit = jest.fn().mockResolvedValue('created');
    const onStart = jest.fn();
    render(<SignupScreen onSubmit={onSubmit} onStart={onStart} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
    fireEvent.change(screen.getByLabelText('Your position'), { target: { value: 'CM' } });
    fireEvent.click(screen.getByTestId('join'));
    expect(await screen.findByTestId('signup-error')).toHaveTextContent('13 or older');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('age-check'));
    fireEvent.click(screen.getByTestId('join'));
    await screen.findByTestId('signup-confirmation');
    expect(onSubmit).toHaveBeenCalledWith({ email: 'player@example.com', position: 'CM', isThirteenOrOlder: true });
    expect(screen.getByText(/Day 1 is open now/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('start-day-1'));
    expect(onStart).toHaveBeenCalled();
  });

  test('an address already signed up gets the same answer (no way to check who joined)', async () => {
    render(<SignupScreen onSubmit={jest.fn().mockResolvedValue('exists')} onStart={() => {}} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
    fireEvent.change(screen.getByLabelText('Your position'), { target: { value: 'CM' } });
    fireEvent.click(screen.getByTestId('age-check'));
    fireEvent.click(screen.getByTestId('join'));
    expect(await screen.findByText("You're in!")).toBeInTheDocument();
    expect(screen.getByTestId('start-day-1')).toBeInTheDocument();
  });

  test('a key moment: one answer even on a double tap, then the grades and the real play link', async () => {
    const stories = momentsForDay(1);
    const s = stories[0];
    const onAnswer = jest.fn();
    const onWatch = jest.fn();
    const onFairVote = jest.fn();
    render(
      <StoryPuzzleScreen
        day={1}
        stories={stories}
        progress={{ answers: {} }}
        onAnswer={onAnswer}
        onWatch={onWatch}
        onFairVote={onFairVote}
        onClose={() => {}}
        onFinish={() => {}}
      />
    );
    expect(screen.queryByTestId('fair-vote')).not.toBeInTheDocument();
    expect(screen.getByTestId('bravo-bubble')).toHaveTextContent(s.question);
    const wrong = s.options.find((o) => o.id !== s.answer)!;
    const button = screen.getByTestId(`option-${wrong.id}`);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(s, 0, expect.objectContaining({ optionId: wrong.id, correct: false, shade: wrong.shade }));
    expect(await screen.findByTestId(`grade-${s.answer}`)).toHaveTextContent('What the pro did');
    expect(screen.getByTestId(`grade-${wrong.id}`)).toHaveTextContent('Your pick');
    expect(screen.getByTestId('bravo-bubble')).toHaveTextContent(s.bravo[wrong.shade] ?? '');
    const watch = screen.getByTestId('watch-real-play');
    expect(watch).toHaveAttribute('href', watchUrl(s));
    expect(watch).toHaveAttribute('target', '_blank');
    fireEvent.click(watch);
    expect(onWatch).toHaveBeenCalledWith(s);
    // "Was this fair?" shows with the reveal; optional, Next is right there.
    expect(screen.getByTestId('fair-vote')).toHaveTextContent('Was this fair?');
    expect(screen.getByTestId('fair-vote').textContent).not.toMatch(/[\u2013\u2014]/);
    fireEvent.click(screen.getByLabelText('Not fair'));
    expect(onFairVote).toHaveBeenCalledWith(s, 'down');
    expect(screen.getByTestId('next-puzzle')).toBeEnabled();
  });

  test('the path shows today, a locked tomorrow and locked position paths', () => {
    render(<PathScreen day={1} progress={{}} hop={false} unlockAt={null} nextSoon={false} now={0} onHopDone={() => {}} onStart={() => {}} onShowDone={() => {}} />);
    expect(screen.getByTestId('path-cta')).toHaveTextContent('Start Day 1');
    for (const code of ['GK', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST']) {
      expect(screen.getByTestId(`locked-path-${code}`)).toHaveAttribute('aria-label', expect.stringContaining('locked'));
    }
    expect(screen.getByTestId('level-1')).toHaveAttribute('aria-label', 'Day 1, today');
    expect(screen.getByTestId('level-2')).toHaveAttribute('aria-label', 'Day 2, locked');
  });

  test('waiting for the next day: a countdown on the path and on its sign', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const progress = { 1: { answers: {}, completedAt: '2026-12-14T07:00:00.000Z', hopShown: true } };
    render(
      <PathScreen
        day={1}
        progress={progress}
        hop={false}
        unlockAt={now + 5 * 3600 * 1000 + 4 * 60 * 1000 + 9000}
        nextSoon={false}
        now={now}
        onHopDone={() => {}}
        onStart={() => {}}
        onShowDone={() => {}}
      />
    );
    expect(screen.getByTestId('path-countdown')).toHaveTextContent('Day 2 opens in 5:04:09');
    expect(screen.getByTestId('sign-countdown')).toHaveTextContent('OPENS IN 5:04:09');
    expect(screen.getByTestId('level-1')).toHaveAttribute('aria-label', 'Day 1, done');
    expect(screen.getByTestId('level-2')).toHaveAttribute('aria-label', 'Day 2, locked');
    expect(screen.getByTestId('path-cta')).toHaveTextContent('Day 1 done. See your score');
  });

  test('a day without its key moments yet says coming soon and cannot start', () => {
    const empty = Array.from({ length: TOTAL_DAYS }, (_, i) => i + 1).find((d) => momentsForDay(d).length === 0);
    if (!empty) return; // every day has its moments
    render(<PathScreen day={empty} progress={{}} hop={false} unlockAt={null} nextSoon={false} now={0} onHopDone={() => {}} onStart={() => {}} onShowDone={() => {}} />);
    expect(screen.getByTestId('path-cta')).toHaveTextContent(`Day ${empty} plays are coming soon`);
    expect(screen.getByTestId('path-cta')).toBeDisabled();
    expect(screen.getByTestId(`level-${empty}`)).toHaveAttribute('aria-label', `Day ${empty}, soon`);
  });
});

jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  createSignup: jest.fn(),
  fetchProgress: jest.fn().mockResolvedValue(null),
  completeDay: jest.fn().mockResolvedValue(null),
}));

/** A browser that has joined (a test copy: it plays here, nothing on a server). */
const joinedHere = () => {
  window.localStorage.clear();
  window.localStorage.setItem('tq_player_v1', JSON.stringify('test-copy'));
};

describe('reset on load (local development builds only)', () => {
  const seed = () => {
    window.localStorage.setItem('tq_progress_v1', JSON.stringify({ 1: { answers: { x: { optionId: 'a', correct: true, ms: 1 } } } }));
    window.localStorage.setItem('tq_signup_id', JSON.stringify('11111111-1111-4111-8111-111111111111'));
  };
  // A fresh page load (the page reads the address bar once per load) in a
  // build with this NODE_ENV.
  const loadPage = async (nodeEnv: string, url: string) => {
    const env = process.env as Record<string, string | undefined>;
    const before = env.NODE_ENV;
    env.NODE_ENV = nodeEnv;
    try {
      window.history.replaceState(null, '', url);
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const page = require('./TacticQuizPage');
      page.newPageLoadForTests();
      const view = render(React.createElement(page.default));
      expect(await screen.findByText('Can you read the game?')).toBeInTheDocument();
      view.unmount();
    } finally {
      env.NODE_ENV = before;
      // The next test's page reads its own address bar.
      require('./TacticQuizPage').newPageLoadForTests();
    }
  };

  test('a production build never resets on load, with or without ?reset=1', async () => {
    for (const url of ['/tactic-2d-quiz', '/tactic-2d-quiz?reset=1']) {
      seed();
      await loadPage('production', url);
      expect(window.localStorage.getItem('tq_progress_v1')).toContain('"x"');
      expect(window.localStorage.getItem('tq_signup_id')).toContain('11111111');
    }
    // And the address bar is left as it was (no change for production).
    expect(window.location.search).toBe('?reset=1');
    window.localStorage.clear();
  });

  test('a local development build starts this browser over on every load', async () => {
    seed();
    window.localStorage.setItem('other_site_key', 'kept');
    await loadPage('development', '/tactic-2d-quiz');
    expect(window.localStorage.getItem('tq_progress_v1')).toBeNull();
    expect(window.localStorage.getItem('tq_signup_id')).toBeNull();
    expect(window.localStorage.getItem('other_site_key')).toBe('kept');
    window.localStorage.clear();
  });

  test('the rule: development always; otherwise only ?reset=1 where previews are on', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { shouldResetOnLoad } = require('./TacticQuizPage');
    expect(shouldResetOnLoad('development', false, false)).toBe(true);
    expect(shouldResetOnLoad('production', false, false)).toBe(false);
    expect(shouldResetOnLoad('production', false, true)).toBe(false);
    expect(shouldResetOnLoad('production', true, false)).toBe(false);
    expect(shouldResetOnLoad('production', true, true)).toBe(true);
    expect(shouldResetOnLoad('test', true, false)).toBe(false);
  });
});

describe('whole page', () => {
  const api = jest.requireMock('./api') as { createSignup: jest.Mock; fetchProgress: jest.Mock; completeDay: jest.Mock };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const pageModule = require('./TacticQuizPage');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const TacticQuizPage = require('./TacticQuizPage').default;

  test('a new browser sees the join form; an old forwarded link does not sign it in', async () => {
    // An old-style email link with the sender's row id, opened by someone else.
    window.history.replaceState(
      null,
      '',
      '/tactic-2d-quiz?u=11111111-1111-4111-8111-111111111111&utm_source=email&utm_content=day1'
    );
    render(<TacticQuizPage />);
    expect(await screen.findByText('Can you read the game?')).toBeInTheDocument();
    expect(screen.queryByTestId('path')).not.toBeInTheDocument();
    expect(getSignupId()).toBeNull();
    expect(window.location.search).toBe('');
  });

  test('"Was this fair?": one vote per moment, changeable, sent with the moment, day and result', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const analytics = require('./analytics');
    const spy = jest.spyOn(analytics, 'track');
    joinedHere();
    render(<TacticQuizPage />);
    fireEvent.click(await screen.findByText('Start Day 1'));
    const first = momentsForDay(1)[0];
    const wrong = first.options.find((o) => o.id !== first.answer)!;
    fireEvent.click(await screen.findByTestId(`option-${wrong.id}`));
    fireEvent.click(await screen.findByLabelText('Not fair'));
    fireEvent.click(screen.getByLabelText('Not fair')); // the same again: no new vote
    expect(screen.getByTestId('fair-vote')).toHaveTextContent('Thanks for the vote!');
    expect(screen.getByLabelText('Not fair')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByLabelText('Fair')); // changed their mind
    const votes = spy.mock.calls.filter(([e]) => e === 'puzzle_fair_vote').map(([, p]) => p);
    expect(votes).toEqual([
      { day: 1, puzzle_id: first.id, vote: 'down', correct: false, changed: false },
      { day: 1, puzzle_id: first.id, vote: 'up', correct: false, changed: true },
    ]);
    expect(loadProgress()['1'].votes).toEqual({ [first.id]: 'up' });
    // Never blocks moving on.
    fireEvent.click(screen.getByTestId('next-puzzle'));
    expect(await screen.findByTestId(`option-${momentsForDay(1)[1].answer}`)).toBeInTheDocument();
    spy.mockRestore();
    window.localStorage.clear();
  });

  test('day 1 counts as finished on its last answer; then Bravo hops and day 2 opens in 24 hours', async () => {
    joinedHere();
    render(<TacticQuizPage />);
    fireEvent.click(await screen.findByText('Start Day 1'));
    const day = momentsForDay(1);
    for (let i = 0; i < day.length; i++) {
      fireEvent.click(await screen.findByTestId(`option-${day[i].answer}`));
      if (i < day.length - 1) fireEvent.click(await screen.findByTestId('next-puzzle'));
    }
    // Finished without tapping "Finish day".
    expect(loadProgress()['1'].completedAt).toBeTruthy();
    fireEvent.click(await screen.findByTestId('next-puzzle'));
    expect(await screen.findByTestId('bravo')).toBeInTheDocument();
    expect(await screen.findByTestId('tomorrow', {}, { timeout: 6000 })).toHaveTextContent('Day 2 opens in');
    expect(screen.getByTestId('countdown').textContent).toMatch(/^(23:59:\d\d|24:00:00)$/);
    expect(screen.getByText('pro moves today').parentElement).toHaveTextContent(`${day.length} / ${day.length}`);
    // Back on the path: the countdown, and day 2 still closed.
    fireEvent.click(screen.getByText('Back to the path'));
    expect(screen.getByTestId('path-countdown')).toHaveTextContent('Day 2 opens in');
    expect(screen.getByTestId('level-2')).toHaveAttribute('aria-label', 'Day 2, locked');
    window.localStorage.clear();
  }, 20000);

  test('signing up opens day 1 at once, keeps the private key, and records the finished day', async () => {
    window.localStorage.clear();
    pageModule.newPageLoadForTests();
    window.history.replaceState(null, '', '/tactic-2d-quiz');
    const key = 'c'.repeat(64);
    api.createSignup.mockResolvedValueOnce({ status: 'created', id: '44444444-4444-4444-8444-444444444444', token: key });
    render(<TacticQuizPage />);
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'player@example.com' } });
    fireEvent.change(screen.getByLabelText('Your position'), { target: { value: 'CM' } });
    fireEvent.click(screen.getByTestId('age-check'));
    fireEvent.click(screen.getByTestId('join'));
    fireEvent.click(await screen.findByTestId('start-day-1'));
    expect(await screen.findByText('Start Day 1')).toBeInTheDocument();
    expect(window.localStorage.getItem('tq_access_v1')).toBe(JSON.stringify(key));
    window.localStorage.clear();
  });

  test('an email link on another device picks up the person: their days and the countdown', async () => {
    const key = 'd'.repeat(64);
    const H = 3600 * 1000;
    for (const [finishedAgo, expectText] of [
      [25 * H, 'Start Day 2'],
      [2 * H, 'Day 2 opens in'],
    ] as const) {
      window.localStorage.clear();
      pageModule.newPageLoadForTests();
      window.history.replaceState(null, '', `/tactic-2d-quiz?k=${key}&utm_source=email&utm_content=day2`);
      api.fetchProgress.mockResolvedValueOnce({ completions: { 1: Date.now() - finishedAgo }, signupHash: null, clockOffset: 0 });
      const view = render(<TacticQuizPage />);
      expect(await screen.findByText(expectText, { exact: false })).toBeInTheDocument();
      expect(api.fetchProgress).toHaveBeenLastCalledWith(key);
      // The key is kept here and taken off the address bar.
      expect(window.localStorage.getItem('tq_access_v1')).toBe(JSON.stringify(key));
      expect(window.location.search).toBe('');
      expect(screen.getByTestId('level-1')).toHaveAttribute('aria-label', 'Day 1, done');
      view.unmount();
    }
    window.localStorage.clear();
  });

  test('a new device waits for the server: no false day 1 visit; a day played elsewhere has no hop and no 0/5', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const analytics = require('./analytics');
    const spy = jest.spyOn(analytics, 'track');
    const key = 'f'.repeat(64);
    window.localStorage.clear();
    pageModule.newPageLoadForTests();
    window.history.replaceState(null, '', `/tactic-2d-quiz?k=${key}`);
    let answer: (v: unknown) => void = () => {};
    api.fetchProgress.mockReturnValueOnce(new Promise((r) => (answer = r)));
    render(<TacticQuizPage />);
    // Nothing shown (and no visit counted) until the server answers.
    expect(screen.queryByTestId('path')).not.toBeInTheDocument();
    answer({ completions: { 1: Date.now() - 2 * 3600 * 1000 }, signupHash: null, clockOffset: 0 });
    expect(await screen.findByTestId('path-countdown')).toHaveTextContent(/Day 2 opens in (21:59:\d\d|22:00:00)/);
    expect(spy.mock.calls.filter(([e]) => e === 'day_visit')).toEqual([]);
    // Played on another device: no hop, no score screen of its own...
    expect(screen.queryByTestId('day-complete')).not.toBeInTheDocument();
    // ...and when opened, no 0 / 5 and nothing to share.
    fireEvent.click(screen.getByTestId('path-cta'));
    expect(await screen.findByTestId('played-elsewhere')).toHaveTextContent('another device');
    expect(screen.queryByTestId('share')).not.toBeInTheDocument();
    spy.mockRestore();
    window.localStorage.clear();
  });

  test('a finished day the server missed is sent again until it is recorded', async () => {
    const key = '9'.repeat(64);
    window.localStorage.clear();
    window.localStorage.setItem('tq_access_v1', JSON.stringify(key));
    pageModule.newPageLoadForTests();
    window.history.replaceState(null, '', '/tactic-2d-quiz');
    api.completeDay.mockClear();
    api.fetchProgress.mockResolvedValue({ completions: {}, signupHash: null, clockOffset: 0 });
    // The first try fails (offline); the next one is recorded.
    api.completeDay.mockResolvedValueOnce(null).mockResolvedValueOnce(Date.now());
    render(<TacticQuizPage />);
    fireEvent.click(await screen.findByText('Start Day 1'));
    const day = momentsForDay(1);
    for (let i = 0; i < day.length; i++) {
      fireEvent.click(await screen.findByTestId(`option-${day[i].answer}`));
      if (i < day.length - 1) fireEvent.click(await screen.findByTestId('next-puzzle'));
    }
    await waitFor(() => expect(api.completeDay).toHaveBeenCalledTimes(1));
    // Back online: it tries again.
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(api.completeDay).toHaveBeenCalledTimes(2));
    expect(api.completeDay).toHaveBeenLastCalledWith(key, 1);
    api.fetchProgress.mockResolvedValue(null);
    window.localStorage.clear();
  }, 20000);

  test('when the countdown reaches zero, the next day opens', async () => {
    const key = 'e'.repeat(64);
    window.localStorage.clear();
    pageModule.newPageLoadForTests();
    window.history.replaceState(null, '', `/tactic-2d-quiz?k=${key}`);
    api.fetchProgress.mockResolvedValueOnce({ completions: { 1: Date.now() - UNLOCK_MS + 1500 }, signupHash: null, clockOffset: 0 });
    render(<TacticQuizPage />);
    expect(await screen.findByTestId('path-countdown')).toHaveTextContent('Day 2 opens in 0:00:0');
    expect(await screen.findByText('Start Day 2', {}, { timeout: 4000 })).toBeInTheDocument();
    window.localStorage.clear();
  });
});
