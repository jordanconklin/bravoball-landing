import { TIME_ZONE, TOTAL_DAYS } from './config';

/**
 * Today's date as YYYY-MM-DD on the test's clock (TIME_ZONE), so every player
 * and the reminder email agree on which day it is.
 */
export function testDateString(now: Date = new Date(), timeZone: string = TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function toUtcDays(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** Day of the test: 1 on the start date, 2 the day after, and so on. */
export function dayNumber(startDate: string, today: string): number {
  return toUtcDays(today) - toUtcDays(startDate) + 1;
}

export type Phase = { kind: 'signup' } | { kind: 'quiz'; day: number } | { kind: 'ended' };

/** What the page shows: signup until the start date, then days 1 to TOTAL_DAYS. */
export function phaseFor(startDate: string | null, today: string, totalDays: number = TOTAL_DAYS): Phase {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { kind: 'signup' };
  const day = dayNumber(startDate, today);
  if (day < 1) return { kind: 'signup' };
  if (day > totalDays) return { kind: 'ended' };
  return { kind: 'quiz', day };
}
