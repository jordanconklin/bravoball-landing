// PostHog for the browser test only, in its own "Web Quiz" project (never the
// app's project). Events carry the anonymous PostHog id plus, once known, the
// signup's Supabase row id. No email, no name.
import posthog from 'posthog-js';
import { isLiveHost } from './config';
import { Utm } from './progress';

export type QuizEvent =
  | 'signup_page_view'
  | 'signup'
  | 'day_visit'
  | 'quiz_start'
  | 'puzzle_answered'
  | 'day_complete'
  | 'watch_real_play_tap'
  | 'share_tap';

type Props = Record<string, string | number | boolean | null | undefined>;

let ready = false;

const key = () => process.env.REACT_APP_POSTHOG_WEB_QUIZ_KEY;
const host = () => process.env.REACT_APP_POSTHOG_WEB_QUIZ_HOST || 'https://us.i.posthog.com';

/** Drops anything that looks like an email, as a last guard. */
export function scrubProps(props: Props): Props {
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'string' && v.includes('@')) continue;
    out[k] = v;
  }
  return out;
}

/**
 * firstUtm: the first link this browser came in on (kept on every event).
 * visitUtm: this visit's link, e.g. utm_content=day2 from a reminder email.
 */
export function initAnalytics(firstUtm: Utm, visitUtm: Utm, signupId: string | null) {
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
    // Keep query strings (they can hold the row id) out of the URL props.
    sanitize_properties: (properties) => {
      for (const prop of ['$current_url', '$referrer', '$initial_current_url', '$initial_referrer']) {
        const value = properties[prop];
        if (typeof value === 'string') properties[prop] = value.split('?')[0];
      }
      return properties;
    },
  });
  const first: Props = {};
  for (const [k, v] of Object.entries(firstUtm)) first[`first_${k}`] = v;
  posthog.register(scrubProps({ quiz: 'tactic-2d-quiz', ...first }));
  if (Object.keys(visitUtm).length > 0) posthog.register_for_session(scrubProps({ ...visitUtm }));
  ready = true;
  if (signupId) identifySignup(signupId);
}

/** Ties this browser to the signup row (a random uuid, not personal). */
export function identifySignup(signupId: string) {
  if (!ready) return;
  posthog.identify(signupId);
  posthog.register({ signup_id: signupId, signed_up: true });
}

export function track(event: QuizEvent, props: Props = {}) {
  const clean = scrubProps(props);
  if (!ready) {
    if (process.env.NODE_ENV === 'development') console.info('[tactic-quiz analytics]', event, clean);
    return;
  }
  posthog.capture(event, clean);
}
