// What this browser has done in the test, kept in localStorage. Nothing here
// is personal: puzzle answers, the signup's row id and first-touch UTM tags.

export interface AnswerRecord {
  optionId: string;
  correct: boolean;
  ms: number;
}

export type FairVote = 'up' | 'down';

export interface DayProgress {
  answers: Record<string, AnswerRecord>;
  /** "Was this fair?" per moment: the latest tap counts. */
  votes?: Record<string, FairVote>;
  completedAt?: string;
  /** Bravo's hop to the next level has played once. */
  hopShown?: boolean;
}

export type Progress = Record<string, DayProgress>;

const PROGRESS_KEY = 'tq_progress_v1';
const SIGNUP_KEY = 'tq_signup_id';
const VISITS_KEY = 'tq_visit_days_v1';
const UTM_KEY = 'tq_utm_v1';
const ACCESS_KEY = 'tq_access_v1';
const TOKEN = /^[0-9a-f]{64}$/;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

// When the browser blocks storage, progress lives here for the visit.
const memory = new Map<string, string>();

function readJson<T>(key: string, fallback: T): T {
  let raw: string | null | undefined;
  try {
    const s = storage();
    raw = s ? s.getItem(key) : memory.get(key);
  } catch {
    raw = memory.get(key);
  }
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  try {
    const s = storage();
    if (s) {
      s.setItem(key, raw);
      return;
    }
  } catch {
    // Blocked or full storage: keep it for this visit only.
  }
  memory.set(key, raw);
}

/** Starts this browser over (local and preview builds): only this test's keys. */
export function clearTestStorage() {
  memory.clear();
  try {
    const s = storage();
    if (!s) return;
    for (const k of Object.keys(s)) if (k.startsWith('tq_')) s.removeItem(k);
  } catch {
    // Nothing to clear.
  }
}

export function loadProgress(): Progress {
  return readJson<Progress>(PROGRESS_KEY, {});
}

export function dayProgress(progress: Progress, day: number): DayProgress {
  return progress[String(day)] ?? { answers: {} };
}

export function recordAnswer(day: number, puzzleId: string, answer: AnswerRecord): Progress {
  const progress = loadProgress();
  const current = dayProgress(progress, day);
  if (current.answers[puzzleId]) return progress; // first answer counts
  const next = { ...progress, [day]: { ...current, answers: { ...current.answers, [puzzleId]: answer } } };
  writeJson(PROGRESS_KEY, next);
  return next;
}

/**
 * Stores this browser's "Was this fair?" vote on a moment. Changing it is
 * fine; tapping the same vote again changes nothing (changed: false).
 */
export function recordFairVote(
  day: number,
  puzzleId: string,
  vote: FairVote
): { progress: Progress; changed: boolean; previous: FairVote | null } {
  const progress = loadProgress();
  const current = dayProgress(progress, day);
  const previous = current.votes?.[puzzleId] ?? null;
  if (previous === vote) return { progress, changed: false, previous };
  const next = { ...progress, [day]: { ...current, votes: { ...current.votes, [puzzleId]: vote } } };
  writeJson(PROGRESS_KEY, next);
  return { progress: next, changed: true, previous };
}

export function markDayComplete(day: number, now: Date = new Date()): Progress {
  const progress = loadProgress();
  const current = dayProgress(progress, day);
  if (current.completedAt) return progress;
  const next = { ...progress, [day]: { ...current, completedAt: now.toISOString() } };
  writeJson(PROGRESS_KEY, next);
  return next;
}

export function markHopShown(day: number): Progress {
  const progress = loadProgress();
  const next = { ...progress, [day]: { ...dayProgress(progress, day), hopShown: true } };
  writeJson(PROGRESS_KEY, next);
  return next;
}

export function totalCorrect(progress: Progress): number {
  return Object.values(progress).reduce(
    (n, d) => n + Object.values(d.answers).filter((a) => a.correct).length,
    0
  );
}

export function totalAnswered(progress: Progress): number {
  return Object.values(progress).reduce((n, d) => n + Object.keys(d.answers).length, 0);
}

/** Days in a row, ending today or yesterday, with the day's 5 finished. */
export function streak(progress: Progress, today: number): number {
  let day = progress[String(today)]?.completedAt ? today : today - 1;
  let n = 0;
  while (day >= 1 && progress[String(day)]?.completedAt) {
    n++;
    day--;
  }
  return n;
}

/** This browser's private access key (from signup here, or the person's email link). */
export function getAccessToken(): string | null {
  const t = readJson<string | null>(ACCESS_KEY, null);
  return t && TOKEN.test(t) ? t : null;
}

export function setAccessToken(token: string) {
  if (TOKEN.test(token)) writeJson(ACCESS_KEY, token);
}

const PLAYER_KEY = 'tq_player_v1';

/**
 * A browser that joined without a key the server knows: the address had
 * already joined ('exists', the page answers the same way and lets them play
 * here), or a test copy ('test-copy'). Progress then stays in this browser.
 */
export type LocalPlayer = 'exists' | 'test-copy';

export function getLocalPlayer(): LocalPlayer | null {
  const v = readJson<string | null>(PLAYER_KEY, null);
  return v === 'exists' || v === 'test-copy' ? v : null;
}

export function setLocalPlayer(kind: LocalPlayer) {
  writeJson(PLAYER_KEY, kind);
}

/** When each day was finished here (ms), by day. */
export function completionsOf(progress: Progress): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [day, p] of Object.entries(progress)) {
    const ms = p.completedAt ? Date.parse(p.completedAt) : NaN;
    if (Number.isFinite(ms)) out[Number(day)] = ms;
  }
  return out;
}

/**
 * Takes the server's finish times (they time the unlocks and the emails):
 * a day finished on another device shows as done here, and a day finished
 * here gets the server's time.
 */
export function applyServerCompletions(server: Record<number, number>): Progress {
  const progress = loadProgress();
  let next = progress;
  for (const [day, ms] of Object.entries(server)) {
    const iso = new Date(ms).toISOString();
    const current = dayProgress(next, Number(day));
    if (current.completedAt === iso) continue;
    // A day finished on another device: no hop and no score screen here.
    const elsewhere = !current.completedAt;
    next = { ...next, [day]: { ...current, completedAt: iso, ...(elsewhere ? { hopShown: true } : {}) } };
  }
  if (next !== progress) writeJson(PROGRESS_KEY, next);
  return next;
}

export function getSignupId(): string | null {
  const id = readJson<string | null>(SIGNUP_KEY, null);
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export function setSignupId(id: string) {
  if (/^[0-9a-f-]{36}$/i.test(id)) writeJson(SIGNUP_KEY, id);
}

/**
 * Records a visit on a test day. Returns whether it is the first visit that
 * day, and whether this browser had visited on an earlier day.
 */
export function recordDayVisit(day: number): { firstToday: boolean; isReturn: boolean; firstDay: number } {
  const days = readJson<number[]>(VISITS_KEY, []);
  const firstToday = !days.includes(day);
  const earlier = days.filter((d) => d < day);
  if (firstToday) writeJson(VISITS_KEY, [...days, day].sort((a, b) => a - b));
  return { firstToday, isReturn: earlier.length > 0, firstDay: Math.min(day, ...days) };
}

export type Utm = Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term', string>>;

/** First-touch UTM tags (kept from the first link this browser came in on). */
export function getStoredUtm(): Utm {
  return readJson<Utm>(UTM_KEY, {});
}

export function storeUtmIfFirst(utm: Utm) {
  if (Object.keys(utm).length === 0) return;
  if (Object.keys(getStoredUtm()).length > 0) return;
  writeJson(UTM_KEY, utm);
}
