-- Tactics quiz test: changes after 20261209120000_create_tactic_quiz_tables.sql
-- was first applied. Safe to run more than once, and on either earlier
-- version of that file.

-- 1. The send log's status. 'claimed' (being sent; freed only if Resend
--    refuses), 'sent', 'failed' (Resend refused this address, nothing sent),
--    'unknown' (no clear answer; never retried).
alter table public.tactic_quiz_email_sends
  add column if not exists status text not null default 'claimed'
    constraint tactic_quiz_email_sends_status_check
    check (status in ('claimed', 'sent', 'failed', 'unknown'));

-- Rows from before the column existed that have a Resend id were sent.
update public.tactic_quiz_email_sends
set status = 'sent'
where status = 'claimed' and resend_id is not null;

-- 2. Up to 14 test days (the first version allowed 7).
alter table public.tactic_quiz_email_sends
  drop constraint if exists tactic_quiz_email_sends_day_check;
alter table public.tactic_quiz_email_sends
  add constraint tactic_quiz_email_sends_day_check check (day between 1 and 14);

-- 3. The signup throttle sets created_at and unsubscribed_at on the server and
--    checks one signup at a time (the first version did neither).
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
