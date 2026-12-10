-- One-week browser test of the 2D tactics quiz (/tactic-2d-quiz).
-- Lives in the landing site's own Supabase project, never the app's database.

create extension if not exists pgcrypto;

-- Who joined the test. Email is only ever stored with the 13+ box ticked.
create table if not exists public.tactic_quiz_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null
    check (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  position text not null
    check (position in ('GK', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST')),
  is_13_or_older boolean not null check (is_13_or_older),
  utm_source text check (length(utm_source) <= 100),
  utm_medium text check (length(utm_medium) <= 100),
  utm_campaign text check (length(utm_campaign) <= 100),
  utm_content text check (length(utm_content) <= 100),
  utm_term text check (length(utm_term) <= 100),
  unsubscribed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists tactic_quiz_signups_email_key
  on public.tactic_quiz_signups (lower(email));

alter table public.tactic_quiz_signups enable row level security;

-- The page can add a signup but never read, change or delete one.
drop policy if exists "anon_insert_tactic_quiz_signups" on public.tactic_quiz_signups;
create policy "anon_insert_tactic_quiz_signups"
on public.tactic_quiz_signups
for insert
to anon
with check (is_13_or_older and unsubscribed_at is null);

-- The anon key is public, so a script could post rows straight to the table.
-- Keep that bounded: at most 120 signups in any 10 minutes and 2000 in all
-- (the test wants about 40). The cron's dry run also shows the count before
-- anything is sent.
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

drop trigger if exists tactic_quiz_signup_throttle on public.tactic_quiz_signups;
create trigger tactic_quiz_signup_throttle
before insert on public.tactic_quiz_signups
for each row execute function public.tactic_quiz_signup_throttle();

-- The start switch: one row. start_date null = signup page; a date = the quiz
-- starts that day (day 1) and runs for the configured number of days (7).
create table if not exists public.tactic_quiz_config (
  id boolean primary key default true check (id),
  start_date date,
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.tactic_quiz_config (id, start_date)
values (true, null)
on conflict (id) do nothing;

alter table public.tactic_quiz_config enable row level security;

drop policy if exists "anon_read_tactic_quiz_config" on public.tactic_quiz_config;
create policy "anon_read_tactic_quiz_config"
on public.tactic_quiz_config
for select
to anon
using (true);

-- One row per reminder, claimed just before sending, so a retried or
-- overlapping cron never emails anyone twice. status: 'claimed' (being sent;
-- freed only if Resend refuses), 'sent', 'failed' (Resend refused this
-- address, nothing sent), 'unknown' (no clear answer; never retried).
-- No policies: only the server (service role) reads or writes it.
create table if not exists public.tactic_quiz_email_sends (
  signup_id uuid not null references public.tactic_quiz_signups (id) on delete cascade,
  day integer not null check (day between 1 and 14),
  status text not null default 'claimed'
    check (status in ('claimed', 'sent', 'failed', 'unknown')),
  resend_id text,
  sent_at timestamptz not null default timezone('utc', now()),
  primary key (signup_id, day)
);

alter table public.tactic_quiz_email_sends enable row level security;
