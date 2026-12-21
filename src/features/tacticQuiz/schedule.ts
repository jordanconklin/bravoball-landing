// The rolling, per-person schedule: day 1 opens at signup, and finishing day
// N opens day N+1 for that person 24 hours later. Days run 1 to TOTAL_DAYS;
// a day without all its moments yet is "coming soon".
import { TOTAL_DAYS } from './config';
import { momentsForDay } from './moments';

export const UNLOCK_MS = 24 * 60 * 60 * 1000;

/** When each day was finished (ms since epoch), by day number. */
export type Completions = Record<number, number>;

export type Schedule =
  /** [day] is open to play (started or not). */
  | { kind: 'play'; day: number }
  /** [day] is done; day + 1 opens at [unlockAt]. */
  | { kind: 'wait'; day: number; unlockAt: number }
  /** [day] is done; day + 1 has no moments yet. */
  | { kind: 'soon'; day: number }
  /** The last day is done. */
  | { kind: 'ended'; day: number };

/** The last day finished with every day before it finished too (0 for none). */
export function lastDayDone(done: Completions): number {
  let n = 0;
  while (done[n + 1] != null) n++;
  return n;
}

/** When day [day] opens: day 1 at once, later days 24 hours after the day before. */
export function unlockAtFor(done: Completions, day: number): number | null {
  if (day <= 1) return 0;
  const before = done[day - 1];
  return before == null ? null : before + UNLOCK_MS;
}

export function scheduleFor(
  done: Completions,
  now: number,
  totalDays: number = TOTAL_DAYS,
  ready: (day: number) => boolean = (d) => momentsForDay(d).length > 0
): Schedule {
  const n = lastDayDone(done);
  if (n === 0) return { kind: 'play', day: 1 };
  if (n >= totalDays) return { kind: 'ended', day: totalDays };
  if (!ready(n + 1)) return { kind: 'soon', day: n };
  const unlockAt = done[n] + UNLOCK_MS;
  return now >= unlockAt ? { kind: 'play', day: n + 1 } : { kind: 'wait', day: n, unlockAt };
}

/** "5:04:09" (hours:minutes:seconds) until [to]; "0:00:00" once it has passed. */
export function countdownText(to: number, now: number): string {
  const s = Math.max(0, Math.ceil((to - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
