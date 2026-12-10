// Test settings. Change them with env vars (build time) rather than code.

const int = (raw: string | undefined, fallback: number, min: number, max: number) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

/** How many days the test runs (the captain's call: 7). */
export const TOTAL_DAYS = int(process.env.REACT_APP_TACTIC_QUIZ_DAYS, 7, 1, 14);

/** Key moments per day, the same for everyone. */
export const PUZZLES_PER_DAY = int(process.env.REACT_APP_TACTIC_QUIZ_PER_DAY, 5, 1, 10);

/**
 * The one clock everyone's day follows (page and email), so a day starts at
 * the same moment for every player: midnight in this time zone.
 */
export const TIME_ZONE = process.env.REACT_APP_TACTIC_QUIZ_TZ || 'America/New_York';

/**
 * The production site's host name (e.g. www.example.com). Only that host writes
 * signups to the live table and sends analytics; every other host (a Vercel
 * preview, localhost) is a test copy. Unset means nothing is live: safe by default.
 */
export const LIVE_HOST = process.env.REACT_APP_TACTIC_QUIZ_LIVE_HOST || '';

export function isLiveHost(hostname: string = window.location.hostname): boolean {
  return !!LIVE_HOST && hostname === LIVE_HOST;
}
