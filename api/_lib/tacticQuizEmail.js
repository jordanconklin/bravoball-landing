// Reminders for the one-week tactics quiz test (/tactic-2d-quiz), on each
// person's own schedule: day 1 opens at signup, and finishing day N opens day
// N+1 for that person 24 hours later. A cron (hourly) emails everyone whose
// next day has opened since their last email.
//
// Safety: nothing is sent unless TACTIC_QUIZ_EMAIL_ENABLED is exactly "true".
// Otherwise (the default) it runs as a dry run and only logs who would get
// which day's email, with every address redacted. Keys are never logged.
// A row in tactic_quiz_email_sends per (signup, day), claimed before sending
// and kept unless Resend refused, means a retried cron never emails anyone
// twice. One bad address only skips that person.

const crypto = require('crypto');

const BATCH_SIZE = 100; // Resend's batch limit
const PAGE = 500; // rows per Supabase read (its cap is 1000)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/;
const UNLOCK_MS = 24 * 60 * 60 * 1000;

/** Test settings, shared with the page (same env names). */
function settingsFrom(env) {
  const int = (raw, fallback, min, max) => {
    const n = Number(raw);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    totalDays: int(env.REACT_APP_TACTIC_QUIZ_DAYS, 7, 1, 14),
    perDay: int(env.REACT_APP_TACTIC_QUIZ_PER_DAY, 5, 1, 10),
  };
}

/**
 * Who is due a reminder now: people whose next day (the one after the last
 * day they finished, with every day before it finished too) opened 24 hours
 * after that finish, by [now], has its moments, is within the test, and has
 * not been emailed yet. Day 1 opens on the page at signup, so it gets an email
 * only for people who joined before the rolling schedule (day1_email_due) and
 * haven't played yet.
 */
function dueReminders({ signups, completions, sends, now, totalDays, perDay, momentCount = null }) {
  const doneBy = new Map();
  for (const c of completions) {
    const at = Date.parse(c.completed_at);
    if (!Number.isFinite(at)) continue;
    if (!doneBy.has(c.signup_id)) doneBy.set(c.signup_id, new Map());
    doneBy.get(c.signup_id).set(Number(c.day), at);
  }
  const emailed = new Set(sends.map((x) => `${x.signup_id}:${x.day}`));
  const t = now.getTime();
  const out = [];
  for (const s of signups) {
    if (!UUID.test(s.id) || !s.email) continue;
    const days = doneBy.get(s.id) || new Map();
    let last = 0;
    while (days.has(last + 1)) last++;
    if (last === 0) {
      // Joined before the rolling schedule and not played yet: one day 1 email.
      if (s.day1_email_due === true && !emailed.has(`${s.id}:1`)) {
        out.push({ id: s.id, email: s.email, token: TOKEN.test(s.access_token || '') ? s.access_token : null, day: 1, unlockAt: 0 });
      }
      continue;
    }
    const day = last + 1;
    if (day > totalDays) continue;
    if (momentCount != null && momentCount < day * perDay) continue; // coming soon
    const unlockAt = days.get(last) + UNLOCK_MS;
    if (unlockAt > t) continue;
    if (emailed.has(`${s.id}:${day}`)) continue;
    out.push({ id: s.id, email: s.email, token: TOKEN.test(s.access_token || '') ? s.access_token : null, day, unlockAt });
  }
  return out.sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : 1));
}

/** "jordan@example.com" -> "j***@e***.com". Never log a full address. */
function redactEmail(email) {
  const at = String(email).lastIndexOf('@');
  if (at < 1) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local[0]}***@${host[0] || ''}***${tld}`;
}

function shortId(id) {
  return `${String(id).slice(0, 8)}…`;
}

function isSendEnabled(env) {
  return env.TACTIC_QUIZ_EMAIL_ENABLED === 'true';
}

function siteUrlFrom(env) {
  const raw = env.TACTIC_QUIZ_SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return raw.replace(/\/+$/, '');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * The email for the day that just opened. Player-facing copy: no em or en
 * dashes. The play link carries the person's private access key (k), so the
 * page picks up their days on any device; never the row id, which only the
 * unsubscribe link carries.
 */
function buildEmail({ day, signupId, accessToken = null, siteUrl, totalDays = 7 }) {
  const params = new URLSearchParams();
  if (accessToken && TOKEN.test(accessToken)) params.set('k', accessToken);
  params.set('utm_source', 'email');
  params.set('utm_medium', 'email');
  params.set('utm_campaign', 'tactic_2d_quiz');
  params.set('utm_content', `day${day}`);
  const link = `${siteUrl}/tactic-2d-quiz?${params.toString()}`;
  const unsubscribeUrl = `${siteUrl}/api/tactic-quiz/unsubscribe?u=${encodeURIComponent(signupId)}`;
  const last = day === totalDays;
  const subject =
    day === 1 ? 'The tactics test is open: play Day 1' : last ? 'Last day: your final plays are open' : `Day ${day} is open: new plays`;
  const intro =
    day === 1
      ? 'The BravoBall tactics test is open. Start Day 1 now: real match moments, drawn on a 2D pitch. Each new day opens 24 hours after you finish one.'
      : last
        ? 'The last day of your tactics test just opened. Your final plays are waiting.'
        : `Day ${day} of your tactics test just opened. New plays are waiting for you.`;
  const cta = `Play Day ${day}`;
  const text = [intro, '', `${cta}: ${link}`, '', 'Bravo', '', `Stop these emails: ${unsubscribeUrl}`].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f2f3f7;font-family:Poppins,Arial,sans-serif;color:#2b2b33">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:20px;padding:28px">
<tr><td>
<p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;color:#8e8e99;font-weight:700">BRAVOBALL · TACTICAL IQ</p>
<h1 style="margin:0 0 12px;font-size:24px">${escapeHtml(subject)}</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:1.5">${escapeHtml(intro)}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:#70d412;color:#ffffff;text-decoration:none;font-weight:700;font-size:17px;padding:14px 26px;border-radius:16px">${escapeHtml(cta)}</a>
<p style="margin:26px 0 0;font-size:15px">Bravo</p>
<p style="margin:26px 0 0;font-size:12px;color:#8e8e99">You get this because you joined the BravoBall tactics test. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8e8e99">Stop these emails</a>.</p>
</td></tr></table></body></html>`;
  return { subject, text, html, link, unsubscribeUrl };
}

// Resend answered and refused, so nothing went out. Anything else (a
// timeout, a dropped connection, a 5xx, a 409) may have been sent.
const NOT_SENT = new Set([400, 401, 403, 404, 405, 422, 429]);
// Refusals about the message itself (e.g. one bad address in a batch).
const BAD_MESSAGE = new Set([400, 422]);

function wasNotSent(err) {
  return !!err && NOT_SENT.has(err.status);
}

/** The same rule as the signup form and the table's check, plus no header tricks. */
function isSendableAddress(email) {
  const s = String(email || '');
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && !/[<>,;:"()[\]\\]/.test(s);
}

/** Replaces any address in a message with its redacted form. */
function scrub(message) {
  return String(message || '').replace(/[^\s@<>"'`,;:()]+@[^\s@<>"'`,;:()]+/g, (m) => redactEmail(m));
}

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/**
 * Runs one cron tick: emails everyone whose next day has opened.
 * store: { loadPeople() -> { signups: [{id, email, access_token}],
 *            completions: [{signup_id, day, completed_at}], sends: [{signup_id, day}] },
 *          claimSends(day, ids) -> ids newly claimed,
 *          releaseSends(day, ids) (only rows still 'claimed'),
 *          markSends(day, [{signupId, status: 'sent'|'failed'|'unknown', resendId?}]) }
 * sendBatch: async (emails, idempotencyKey) -> [{ id }]
 * sendOne: async (email, idempotencyKey) -> { id }
 * Both throw an Error with .status set when Resend answered with an error.
 *
 * At most once per person per day: a person's (signup, day) row is claimed
 * before any send and is only freed when Resend definitely refused the
 * request. A send whose outcome is unknown stays claimed ('unknown') and is
 * never retried. One bad address only skips that person.
 */
async function runReminders({
  env,
  now = new Date(),
  store,
  sendBatch,
  sendOne,
  log = console.log,
  forceDryRun = false,
  momentCount = null,
  pauseMs = 600, // between single sends (Resend allows about 2 a second)
  retryMs = 1000, // first wait after a 429
}) {
  const { totalDays, perDay } = settingsFrom(env);
  const people = await store.loadPeople();
  const due = dueReminders({ ...people, now, totalDays, perDay, momentCount });
  const dryRun = forceDryRun || !isSendEnabled(env);
  const siteUrl = siteUrlFrom(env);
  if (!siteUrl) throw new Error('TACTIC_QUIZ_SITE_URL is not set');
  const byDay = {};
  for (const r of due) byDay[r.day] = (byDay[r.day] || 0) + 1;

  if (dryRun) {
    let bad = 0;
    for (const r of due) {
      const email = buildEmail({ day: r.day, signupId: r.id, accessToken: r.token, siteUrl, totalDays });
      const ok = isSendableAddress(r.email);
      if (!ok) bad++;
      log(
        `[tactic-quiz email][dry-run] day ${r.day} (${r.unlockAt ? `opened ${new Date(r.unlockAt).toISOString()}` : 'joined before the rolling schedule'}) -> ${redactEmail(r.email)} (signup ${shortId(r.id)}): ${
          ok ? `"${email.subject}"` : 'skipped, the address is not valid'
        }`,
      );
    }
    log(
      `[tactic-quiz email][dry-run] would send ${due.length - bad} email(s)${bad ? `, skip ${bad} bad address(es)` : ''}; sending is off`,
    );
    return { status: 'dry-run', count: due.length - bad, skipped: bad, byDay };
  }

  if (!due.length) {
    log('[tactic-quiz email] nobody has a newly opened day; nothing sent');
    return { status: 'sent', count: 0, skipped: 0, byDay };
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
  if (!env.TACTIC_QUIZ_EMAIL_FROM) throw new Error('TACTIC_QUIZ_EMAIL_FROM is not set');
  if (typeof sendBatch !== 'function' || typeof sendOne !== 'function') throw new Error('no email sender');

  let sent = 0;
  let skipped = 0;
  // Each day that opened for someone, its people together (the send log and
  // the keys are per person and day).
  const sendDay = async (day, recipients) => {
    const messageFor = (r) => {
      const email = buildEmail({ day, signupId: r.id, accessToken: r.token, siteUrl, totalDays });
      return {
        from: env.TACTIC_QUIZ_EMAIL_FROM,
        to: [r.email],
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: {
          'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      };
    };
    const who = (r) => `${redactEmail(r.email)} (signup ${shortId(r.id)})`;
    // A failed write here leaves the row 'claimed': still never re-sent.
    const mark = async (rows) => {
      try {
        await store.markSends(day, rows);
      } catch (err) {
        log(`[tactic-quiz email] day ${day}: could not update the send log: ${scrub(err.message)}`);
      }
    };
    // Waits and tries again on a 429 (rate limit: nothing was sent).
    const withRetry = async (fn) => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fn();
        } catch (err) {
          if (err && err.status === 429 && attempt < 3) {
            await sleep(retryMs * (attempt + 1));
            continue;
          }
          throw err;
        }
      }
    };

    // One at a time, each with its own key (person + day), so a bad address
    // only skips that person and Resend itself drops a repeat within 24 hours.
    const sendEach = async (list) => {
      let n = 0;
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (k > 0) await sleep(pauseMs);
        try {
          const res = await withRetry(() => sendOne(messageFor(r), `tactic-quiz-day${day}-${r.id}`));
          await mark([{ signupId: r.id, status: 'sent', resendId: (res && res.id) || null }]);
          n++;
        } catch (err) {
          if (err && BAD_MESSAGE.has(err.status)) {
            await mark([{ signupId: r.id, status: 'failed' }]);
            log(`[tactic-quiz email] day ${day}: Resend refused ${who(r)} (${err.status}); skipped`);
          } else if (wasNotSent(err)) {
            // A problem with the key, domain or rate: nobody from here on was
            // sent, so free them for the next run and stop.
            await store.releaseSends(
              day,
              list.slice(k).map((x) => x.id),
            );
            throw err;
          } else {
            await mark([{ signupId: r.id, status: 'unknown' }]);
            log(`[tactic-quiz email] day ${day}: no clear answer for ${who(r)}; it may have been sent, so it is not retried`);
          }
        }
      }
      return n;
    };

    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const slice = recipients.slice(i, i + BATCH_SIZE);
      // Claim each (person, day) before sending: a row already there means
      // someone was emailed (or is being emailed) and is skipped.
      const claimed = new Set(
        await store.claimSends(
          day,
          slice.map((r) => r.id),
        ),
      );
      const chunk = slice.filter((r) => claimed.has(r.id));
      if (!chunk.length) continue;

      // An address that can't work would make Resend refuse the whole batch.
      const bad = chunk.filter((r) => !isSendableAddress(r.email));
      if (bad.length) {
        await mark(bad.map((r) => ({ signupId: r.id, status: 'failed' })));
        for (const r of bad) log(`[tactic-quiz email] day ${day}: skipped ${who(r)}, the address is not valid`);
        skipped += bad.length;
      }
      const good = chunk.filter((r) => isSendableAddress(r.email));
      if (!good.length) continue;

      // Everyone here is claimed and never freed unless Resend refuses, so a
      // re-run can't include them again whatever this key is.
      const batchKey = `tactic-quiz-day${day}-${crypto
        .createHash('sha256')
        .update(good.map((r) => r.id).join(','))
        .digest('hex')
        .slice(0, 40)}`;
      let results;
      try {
        results = await withRetry(() => sendBatch(good.map(messageFor), batchKey));
      } catch (err) {
        if (err && BAD_MESSAGE.has(err.status)) {
          // Resend refused the whole batch over one message: send one by one.
          log(`[tactic-quiz email] day ${day}: Resend refused the batch (${err.status}); sending one at a time`);
          const n = await sendEach(good);
          sent += n;
          skipped += good.length - n;
          log(`[tactic-quiz email] day ${day}: sent ${n} of ${good.length} one at a time`);
          continue;
        }
        if (wasNotSent(err)) {
          await store.releaseSends(
            day,
            good.map((r) => r.id),
          );
        } else {
          // It may have gone out: keep the claims so nobody gets it twice.
          await mark(good.map((r) => ({ signupId: r.id, status: 'unknown' })));
          log(
            `[tactic-quiz email] day ${day}: no clear answer for a batch of ${good.length}; they may have been sent, so they are not retried`,
          );
        }
        throw err;
      }
      await mark(good.map((r, j) => ({ signupId: r.id, status: 'sent', resendId: (results && results[j] && results[j].id) || null })));
      sent += good.length;
      log(`[tactic-quiz email] day ${day}: sent ${good.length} email(s) (${sent}/${recipients.length})`);
    }
  };

  for (const day of Object.keys(byDay)
    .map(Number)
    .sort((a, b) => a - b)) {
    await sendDay(
      day,
      due.filter((r) => r.day === day),
    );
  }
  return { status: 'sent', count: sent, skipped, byDay };
}

/** Supabase-backed store (service role, server only). */
function supabaseStore(sb) {
  return {
    async loadPeople() {
      // Read in pages: Supabase returns at most 1000 rows per request.
      const all = async (query, what) => {
        const rows = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await query().range(from, from + PAGE - 1);
          if (error) throw new Error(`${what} read failed: ${error.message}`);
          rows.push(...(data || []));
          if (!data || data.length < PAGE) return rows;
        }
      };
      const signups = await all(
        () =>
          sb
            .from('tactic_quiz_signups')
            .select('id, email, access_token, day1_email_due')
            .is('unsubscribed_at', null)
            .eq('is_13_or_older', true)
            .order('id'),
        'signups',
      );
      const completions = await all(
        () => sb.from('tactic_quiz_day_completions').select('signup_id, day, completed_at').order('signup_id').order('day'),
        'completions',
      );
      const sends = await all(() => sb.from('tactic_quiz_email_sends').select('signup_id, day').order('signup_id').order('day'), 'sends');
      return { signups, completions, sends };
    },
    async claimSends(day, ids) {
      const { data, error } = await sb
        .from('tactic_quiz_email_sends')
        .upsert(
          ids.map((id) => ({ signup_id: id, day })),
          { onConflict: 'signup_id,day', ignoreDuplicates: true },
        )
        .select('signup_id');
      if (error) throw new Error(`send claim failed: ${error.message}`);
      return (data || []).map((r) => r.signup_id);
    },
    async releaseSends(day, ids) {
      if (!ids.length) return;
      const { error } = await sb.from('tactic_quiz_email_sends').delete().eq('day', day).in('signup_id', ids).eq('status', 'claimed');
      if (error) throw new Error(`send release failed: ${error.message}`);
    },
    async markSends(day, rows) {
      for (const r of rows) {
        const patch = { status: r.status };
        if (r.resendId) patch.resend_id = r.resendId;
        const { error } = await sb.from('tactic_quiz_email_sends').update(patch).eq('day', day).eq('signup_id', r.signupId);
        if (error) throw new Error(`send log write failed: ${error.message}`);
      }
    },
  };
}

async function resendRequest(fetchImpl, apiKey, path, payload, idempotencyKey) {
  let res;
  try {
    res = await fetchImpl(`https://api.resend.com${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    // No answer: it may or may not have been sent (no .status).
    throw new Error(`Resend did not answer: ${scrub(err && err.message)}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Resend failed with status ${res.status}: ${scrub((body && body.message) || 'no message')}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

/** Resend batch send (up to 100). Errors never include the key or an address. */
function resendBatchSender(apiKey, fetchImpl = fetch) {
  return async (emails, idempotencyKey) => {
    const body = await resendRequest(fetchImpl, apiKey, '/emails/batch', emails, idempotencyKey);
    return (body && body.data) || [];
  };
}

/** Resend single send. */
function resendSender(apiKey, fetchImpl = fetch) {
  return async (email, idempotencyKey) => {
    const body = await resendRequest(fetchImpl, apiKey, '/emails', email, idempotencyKey);
    return { id: (body && body.id) || null };
  };
}

module.exports = {
  UUID,
  buildEmail,
  dueReminders,
  isSendEnabled,
  isSendableAddress,
  redactEmail,
  resendBatchSender,
  resendSender,
  runReminders,
  scrub,
  siteUrlFrom,
  settingsFrom,
  supabaseStore,
};
