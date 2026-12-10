// Supabase calls for the browser test. Uses the landing site's own Supabase
// project (REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY), never the
// app's database. The anon key can only add a signup, and read or record the
// finished days of the one signup whose private access key it is given (two
// narrow functions, see the rolling-days migration).
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isLiveHost } from './config';
import { Utm } from './progress';

let client: SupabaseClient | null | undefined;

function getClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.REACT_APP_SUPABASE_URL;
  const anonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
  client = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: false } }) : null;
  return client;
}

export class NotConfiguredError extends Error {
  constructor() {
    super('Supabase is not configured for this site');
  }
}

/** Only the live site (or a local copy allowed to write) talks to the table and functions. */
function canUseServer(): boolean {
  return isLiveHost() || process.env.REACT_APP_TACTIC_QUIZ_ALLOW_TEST_WRITES === 'true';
}

/** A private access key: 32 random bytes as 64 hex characters. */
export function newAccessToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * A time from the server (ms). Server times are moments with a zone; one
 * without a zone is read as UTC, never as this browser's local time.
 */
export function parseServerTime(t: string): number {
  return Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/i.test(t) ? t : `${t}Z`);
}

export interface ServerProgress {
  /** When each day was finished, on the server's clock (ms). */
  completions: Record<number, number>;
  /** SHA-256 of the signup's row id: the only id analytics sees. */
  signupHash: string | null;
  /** The server's clock minus this browser's, in ms. */
  clockOffset: number;
}

/** This person's finished days, or null (no server, unknown key, or offline). */
export async function fetchProgress(token: string): Promise<ServerProgress | null> {
  if (!canUseServer()) return null;
  const sb = getClient();
  if (!sb) return null;
  const asked = Date.now();
  const { data, error } = await sb.rpc('tactic_quiz_progress', { p_token: token });
  if (error || !data) return null;
  const raw = data as { completions?: Record<string, string>; signup_hash?: string; server_now?: string };
  const completions: Record<number, number> = {};
  for (const [day, at] of Object.entries(raw.completions ?? {})) {
    const ms = parseServerTime(at);
    if (/^\d{1,2}$/.test(day) && Number.isFinite(ms)) completions[Number(day)] = ms;
  }
  const serverNow = raw.server_now ? parseServerTime(raw.server_now) : NaN;
  const clockOffset = Number.isFinite(serverNow) ? serverNow - (asked + Date.now()) / 2 : 0;
  const hash = typeof raw.signup_hash === 'string' && /^[0-9a-f]{64}$/.test(raw.signup_hash) ? raw.signup_hash : null;
  return { completions, signupHash: hash, clockOffset };
}

/** Records that this person finished [day]; when it was recorded (server clock, ms), or null. */
export async function completeDay(token: string, day: number): Promise<number | null> {
  if (!canUseServer()) return null;
  const sb = getClient();
  if (!sb) return null;
  const { data, error } = await sb.rpc('tactic_quiz_complete_day', { p_token: token, p_day: day });
  if (error || !data) return null;
  const ms = parseServerTime(String(data));
  return Number.isFinite(ms) ? ms : null;
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * created: saved, with the row id and the private key this browser keeps.
 * exists: the address had already joined (the page answers the same way).
 * test-copy: a preview or local copy, nothing saved.
 */
export type SignupResult = { status: 'created'; id: string; token: string } | { status: 'exists' } | { status: 'test-copy' };

/** A v4 uuid, also on browsers without crypto.randomUUID (Safari before 15.4). */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function createSignup(input: {
  email: string;
  position: string;
  isThirteenOrOlder: boolean;
  utm: Utm;
}): Promise<SignupResult> {
  // Never store an email without the 13+ box ticked (the table refuses it too).
  if (!input.isThirteenOrOlder) throw new Error('13+ confirmation is required');
  const email = input.email.trim();
  if (!isValidEmail(email)) throw new Error('Invalid email');
  // A preview or local copy of the site never writes to the live table.
  if (!canUseServer()) return { status: 'test-copy' };
  const sb = getClient();
  if (!sb) throw new NotConfiguredError();
  const id = newId();
  const token = newAccessToken();
  const clip = (v?: string) => (v ? v.slice(0, 100) : null);
  const { error } = await sb.from('tactic_quiz_signups').insert([
    {
      id,
      email,
      position: input.position,
      is_13_or_older: true,
      access_token: token,
      utm_source: clip(input.utm.utm_source),
      utm_medium: clip(input.utm.utm_medium),
      utm_campaign: clip(input.utm.utm_campaign),
      utm_content: clip(input.utm.utm_content),
      utm_term: clip(input.utm.utm_term),
    },
  ]);
  if (error) {
    if (error.code === '23505') return { status: 'exists' };
    throw error;
  }
  return { status: 'created', id, token };
}
