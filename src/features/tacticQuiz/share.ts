import { Progress, dayProgress } from './progress';
import { momentsForDay } from './moments';

/** The day's result as squares, puzzle order: green best move, red not. */
export function resultSquares(progress: Progress, day: number): string {
  const answers = dayProgress(progress, day).answers;
  return momentsForDay(day)
    .map(({ id }) => (answers[id] ? (answers[id].correct ? '🟩' : '🟥') : '⬜'))
    .join('');
}

export function dayScore(progress: Progress, day: number): number {
  const answers = dayProgress(progress, day).answers;
  return momentsForDay(day).filter(({ id }) => answers[id]?.correct).length;
}

/** Shareable text: the score and a clean link, nothing personal. */
export function shareText(progress: Progress, day: number, link: string): string {
  const total = momentsForDay(day).length;
  return [
    `BravoBall Tactical IQ, Day ${day}: ${dayScore(progress, day)}/${total}`,
    resultSquares(progress, day),
    'Can you read the game better?',
    link,
  ].join('\n');
}

/** The page link with no query string (never the row id or UTM tags). */
export function cleanLink(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

export async function shareScore(text: string): Promise<'native' | 'clipboard' | 'none'> {
  const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ text });
      return 'native';
    } catch {
      // Cancelled or blocked: fall through to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'clipboard';
  } catch {
    return 'none';
  }
}
