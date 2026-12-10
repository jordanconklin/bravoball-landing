// Supabase calls for the browser test. Uses the landing site's own Supabase
// project (REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY), never the
// app's database. The anon key can only add a signup and read the start date.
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

/** The start switch: null until the captain sets a start date. */
export async function fetchStartDate(): Promise<string | null> {
  const sb = getClient();
  if (!sb) throw new NotConfiguredError();
  const { data, error } = await sb.from('tactic_quiz_config').select('start_date').eq('id', true).maybeSingle();
  if (error) throw error;
  return (data?.start_date as string | null) ?? null;
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export type SignupResult = { status: 'created'; id: string } | { status: 'exists' } | { status: 'test-copy' };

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
  if (!isLiveHost() && process.env.REACT_APP_TACTIC_QUIZ_ALLOW_TEST_WRITES !== 'true') return { status: 'test-copy' };
  const sb = getClient();
  if (!sb) throw new NotConfiguredError();
  const id = newId();
  const clip = (v?: string) => (v ? v.slice(0, 100) : null);
  const { error } = await sb.from('tactic_quiz_signups').insert([
    {
      id,
      email,
      position: input.position,
      is_13_or_older: true,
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
  return { status: 'created', id };
}
