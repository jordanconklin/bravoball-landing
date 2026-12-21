-- Tactics quiz test: a rolling, per-person schedule instead of one start date.
-- Day 1 opens at signup; finishing day N opens day N+1 for that person 24
-- hours later, and the reminder email goes out then. Safe to run more than
-- once. Apply after 20261209120000 and 20261209180000.

-- 1. A private key per signup (64 hex characters, made by the browser at
--    signup). It lets that person's browsers, and their email links, read and
--    record their own days through the two functions below. Nobody else can:
--    the public key still cannot read this table at all.
alter table public.tactic_quiz_signups
  add column if not exists access_token text;

alter table public.tactic_quiz_signups
  drop constraint if exists tactic_quiz_signups_access_token_check;
alter table public.tactic_quiz_signups
  add constraint tactic_quiz_signups_access_token_check
  check (access_token is null or access_token ~ '^[0-9a-f]{64}$');

-- People who joined before this change were waiting for a shared start date
-- and were promised an email when it starts. They get one "Day 1 is open"
-- email (with their key in the link), then the usual rolling reminders.
alter table public.tactic_quiz_signups
  add column if not exists day1_email_due boolean not null default false;

-- Rows from before this change: flag the day 1 email and give them a key (two
-- random uuids, dashes dropped), so their email links work too. Only rows
-- without a key, so running this again changes nothing.
update public.tactic_quiz_signups
set day1_email_due = true,
    access_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
where access_token is null;

-- The signup trigger also clears that flag on every new row, so a signup
-- can't ask for the day 1 email itself (otherwise the same as before).
create or replace function public.tactic_quiz_signup_throttle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- The server's clock, never the caller's (a script can't back-date rows
  -- past the limit), and one signup checked at a time.
  new.created_at := timezone('utc', now());
  new.unsubscribed_at := null;
  new.day1_email_due := false;
  perform pg_advisory_xact_lock(hashtext('tactic_quiz_signups'));
  if (select count(*) from public.tactic_quiz_signups
      where created_at > timezone('utc', now()) - interval '10 minutes') >= 120 then
    raise exception 'too many signups right now, try again later' using errcode = 'P0001';
  end if;
  if (select count(*) from public.tactic_quiz_signups) >= 2000 then
    raise exception 'the test is full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.tactic_quiz_signup_throttle() from public, anon, authenticated;

create unique index if not exists tactic_quiz_signups_access_token_key
  on public.tactic_quiz_signups (access_token);

-- New signups must bring their key.
drop policy if exists "anon_insert_tactic_quiz_signups" on public.tactic_quiz_signups;
create policy "anon_insert_tactic_quiz_signups"
on public.tactic_quiz_signups
for insert
to anon
with check (is_13_or_older and unsubscribed_at is null and access_token is not null);

-- 2. When each person finished each day, on the server's clock. No policies:
--    only the functions below and the server (service role) touch it.
create table if not exists public.tactic_quiz_day_completions (
  signup_id uuid not null references public.tactic_quiz_signups (id) on delete cascade,
  day integer not null check (day between 1 and 14),
  completed_at timestamptz not null default now(),
  primary key (signup_id, day)
);

-- A moment in time (with its zone), so the page reads it right anywhere.
alter table public.tactic_quiz_day_completions alter column completed_at set default now();

alter table public.tactic_quiz_day_completions enable row level security;

-- 3. The two calls the page may make, each for the one signup whose key it
--    holds. An unknown or malformed key gets null, never an error that says
--    whether a key exists.

-- The person's finished days, a one-way hash of their row id (the only id
-- analytics ever sees) and the server's clock.
create or replace function public.tactic_quiz_progress(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  sid uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select id into sid from public.tactic_quiz_signups where access_token = p_token;
  if sid is null then
    return null;
  end if;
  return jsonb_build_object(
    'signup_hash', encode(sha256(sid::text::bytea), 'hex'),
    'server_now', now(),
    'completions', coalesce(
      (select jsonb_object_agg(c.day::text, c.completed_at)
       from public.tactic_quiz_day_completions c
       where c.signup_id = sid),
      '{}'::jsonb
    )
  );
end;
$$;

-- Records that the person finished day p_day, once. Day 1 any time; a later
-- day only once the day before is done and this one has opened (24 hours
-- after it, with 5 minutes' grace for clocks). Returns when the day was
-- finished (the first time it was recorded), or null if refused.
create or replace function public.tactic_quiz_complete_day(p_token text, p_day integer)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  sid uuid;
  before_at timestamptz;
  done_at timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_day is null or p_day < 1 or p_day > 14 then
    return null;
  end if;
  select id into sid from public.tactic_quiz_signups where access_token = p_token;
  if sid is null then
    return null;
  end if;
  select completed_at into done_at
  from public.tactic_quiz_day_completions
  where signup_id = sid and day = p_day;
  if done_at is not null then
    return done_at;
  end if;
  if p_day > 1 then
    select completed_at into before_at
    from public.tactic_quiz_day_completions
    where signup_id = sid and day = p_day - 1;
    if before_at is null
       or before_at + interval '24 hours' > now() + interval '5 minutes' then
      return null;
    end if;
  end if;
  insert into public.tactic_quiz_day_completions (signup_id, day)
  values (sid, p_day)
  on conflict (signup_id, day) do nothing;
  select completed_at into done_at
  from public.tactic_quiz_day_completions
  where signup_id = sid and day = p_day;
  return done_at;
end;
$$;

revoke all on function public.tactic_quiz_progress(text) from public;
revoke all on function public.tactic_quiz_complete_day(text, integer) from public;
grant execute on function public.tactic_quiz_progress(text) to anon, authenticated, service_role;
grant execute on function public.tactic_quiz_complete_day(text, integer) to anon, authenticated, service_role;

-- 4. The old start switch is retired: the page no longer reads it. The table
--    stays (it holds one date) and can be dropped once nothing needs it.
comment on table public.tactic_quiz_config is
  'Retired 2026-12-10: the tactics quiz uses a rolling per-person schedule (tactic_quiz_day_completions).';
