// PostHog for the browser test only, in its own "Web Quiz" project (never the
// app's project). Events carry the anonymous PostHog id plus, once known, a
// one-way SHA-256 hash of the signup's row id (signup_hash). The raw row id
// never reaches PostHog: it can unsubscribe someone and is their row's key.
// No email, no name.
import posthog from 'posthog-js';
import { isLiveHost } from './config';
import { Utm } from './progress';

export type QuizEvent =
  | 'signup_page_view'
  | 'signup'
  | 'day_visit'
  | 'countdown_view'
  | 'quiz_start'
  | 'puzzle_answered'
  | 'puzzle_fair_vote'
  | 'day_complete'
  | 'watch_real_play_tap'
  | 'share_tap';

type Props = Record<string, string | number | boolean | null | undefined>;

let ready = false;

const key = () => process.env.REACT_APP_POSTHOG_WEB_QUIZ_KEY;
const host = () => process.env.REACT_APP_POSTHOG_WEB_QUIZ_HOST || 'https://us.i.posthog.com';

// A uuid anywhere in a value. Used only on this page's own props (scrubProps):
// PostHog's own ids (distinct_id, $device_id, $session_id, $window_id) are
// uuids too and must stay. The hash is 64 hex characters, so it never matches.
const RAW_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// The raw row ids this page has seen (lower case). PostHog's final filter
// drops any property holding one of these exactly, and nothing else.
const rawIds = new Set<string>();

function holdsRawId(value: unknown): boolean {
  if (typeof value !== 'string' || rawIds.size === 0) return false;
  const v = value.toLowerCase();
  for (const id of Array.from(rawIds)) if (v.includes(id)) return true;
  return false;
}

/** This page's own props: drops anything that looks like an email or a row id. */
export function scrubProps(props: Props): Props {
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'string' && (v.includes('@') || RAW_ID.test(v))) continue;
    out[k] = v;
  }
  return out;
}

/**
 * The id PostHog sees: SHA-256 of the row id, as hex. One way, so the value
 * in PostHog can't unsubscribe anyone or be read as their row. The same row
 * gives the same hash on every device. Matches Postgres
 * encode(sha256(id::text::bytea), 'hex'). Null when the browser can't hash
 * (then nothing is tied to the signup).
 */
export async function hashSignupId(signupId: string): Promise<string | null> {
  try {
    const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
    if (!subtle) return null;
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(signupId.toLowerCase()));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/**
 * firstUtm: the first link this browser came in on (kept on every event).
 * visitUtm: this visit's link, e.g. utm_content=day2 from a reminder email.
 */
export function initAnalytics(firstUtm: Utm, visitUtm: Utm, signupId: string | null) {
  if (signupId) rawIds.add(signupId.toLowerCase());
  const k = key();
  // Previews and local copies never send events into the decision numbers.
  if (ready || !k || !isLiveHost()) return;
  posthog.init(k, {
    api_host: host(),
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    disable_surveys: true,
    persistence: 'localStorage+cookie',
    person_profiles: 'always',
    // Keep query strings out of the URL props. Last guard: drop any property
    // holding this browser's raw row id. Only that exact id: PostHog's own
    // uuid ids (distinct_id and the rest) are left alone.
    sanitize_properties: (properties) => {
      for (const prop of ['$current_url', '$referrer', '$initial_current_url', '$initial_referrer']) {
        const value = properties[prop];
        if (typeof value === 'string') properties[prop] = value.split('?')[0];
      }
      for (const [prop, value] of Object.entries(properties)) {
        if (holdsRawId(value)) delete properties[prop];
      }
      return properties;
    },
  });
  const first: Props = {};
  for (const [k, v] of Object.entries(firstUtm)) first[`first_${k}`] = v;
  posthog.register(scrubProps({ quiz: 'tactic-2d-quiz', ...first }));
  if (Object.keys(visitUtm).length > 0) posthog.register_for_session(scrubProps({ ...visitUtm }));
  ready = true;
  if (signupId) void identifySignup(signupId);
}

/** Ties this browser to the signup, by the hash of its row id only. */
export async function identifySignup(signupId: string): Promise<void> {
  rawIds.add(signupId.toLowerCase());
  if (!ready) return;
  const hash = await hashSignupId(signupId);
  if (hash) identifyHash(hash);
}

/**
 * Ties this browser to the signup by the hash itself (another device, given
 * it by the server for the person's access key).
 */
export function identifyHash(hash: string) {
  if (!ready || !/^[0-9a-f]{64}$/.test(hash)) return;
  posthog.identify(hash);
  posthog.register({ signup_hash: hash, signed_up: true });
}

export function track(event: QuizEvent, props: Props = {}) {
  const clean = scrubProps(props);
  if (!ready) {
    if (process.env.NODE_ENV === 'development') console.info('[tactic-quiz analytics]', event, clean);
    return;
  }
  posthog.capture(event, clean);
}
