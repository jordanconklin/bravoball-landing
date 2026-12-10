// Daily reminder for the one-week tactics quiz test (/tactic-2d-quiz).
//
// Safety: nothing is sent unless TACTIC_QUIZ_EMAIL_ENABLED is exactly "true".
// Otherwise (the default) it runs as a dry run and only logs who would get
// which day's email, with every address redacted. Keys are never logged.
// A row in tactic_quiz_email_sends per (signup, day) means a retried cron
// never emails anyone twice.

const crypto = require('crypto');

const BATCH_SIZE = 100; // Resend's batch limit
const PAGE = 500; // rows per Supabase read (its cap is 1000)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Test settings, shared with the page (same env names). */
function settingsFrom(env) {
  const int = (raw, fallback, min, max) => {
    const n = Number(raw);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    totalDays: int(env.REACT_APP_TACTIC_QUIZ_DAYS, 7, 1, 14),
    perDay: int(env.REACT_APP_TACTIC_QUIZ_PER_DAY, 5, 1, 10),
    timeZone: env.REACT_APP_TACTIC_QUIZ_TZ || 'America/New_York',
  };
}

/** The date on the test's clock (the same time zone the page uses), YYYY-MM-DD. */
function testDateString(now, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function dayNumber(startDate, today) {
  const toDays = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, dd) / 86400000);
  };
  return toDays(today) - toDays(startDate) + 1;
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
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** The day's email. Player-facing copy: no em or en dashes. */
function buildEmail({ day, signupId, siteUrl, totalDays = 7 }) {
  const params = new URLSearchParams({
    u: signupId,
    utm_source: 'email',
    utm_medium: 'email',
    utm_campaign: 'tactic_2d_quiz',
    utm_content: `day${day}`,
  });
  const link = `${siteUrl}/tactic-2d-quiz?${params.toString()}`;
  const unsubscribeUrl = `${siteUrl}/api/tactic-quiz/unsubscribe?u=${encodeURIComponent(signupId)}`;
  const subject =
    day === 1
      ? 'The tactics test starts today'
      : day === totalDays
        ? 'Last day: your final plays are ready'
        : `Day ${day} is ready: new plays`;
  const intro =
    day === 1
      ? "The BravoBall tactics test starts today. Real match moments, drawn on a 2D pitch. Pick the move, then watch the real play."
      : day === totalDays
        ? 'This is the last day of the test. Your final plays are waiting.'
        : `Day ${day} is live. New plays are waiting for you.`;
  const cta = `Play Day ${day}`;
  const text = [
    intro,
    '',
    `${cta}: ${link}`,
    '',
    'Bravo',
    '',
    `Stop these emails: ${unsubscribeUrl}`,
  ].join('\n');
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

/**
 * Runs one cron tick.
 * store: { getStartDate(), listRecipients(day) -> [{id, email}],
 *          claimSends(day, ids) -> ids newly claimed, releaseSends(day, ids),
 *          recordSends(day, [{signupId, resendId}]) }
 * sendBatch: async (emails, idempotencyKey) -> [{ id }] (only called when sending is enabled)
 */
async function runDailyEmail({
  env,
  now = new Date(),
  store,
  sendBatch,
  log = console.log,
  forceDryRun = false,
  momentCount = null,
}) {
  const { totalDays, perDay, timeZone } = settingsFrom(env);
  const startDate = await store.getStartDate();
  if (!startDate) {
    log('[tactic-quiz email] no start date set; nothing to do');
    return { status: 'not-started' };
  }
  const day = dayNumber(startDate, testDateString(now, timeZone));
  if (day < 1 || day > totalDays) {
    log(`[tactic-quiz email] day ${day} is outside the test (1 to ${totalDays}); nothing to do`);
    return { status: 'outside-test', day };
  }
  // A day without its full set of key moments ("coming soon") gets no email.
  if (momentCount != null && momentCount < day * perDay) {
    log(`[tactic-quiz email] day ${day} has no key moments yet (${momentCount} in the data); nothing sent`);
    return { status: 'no-moments', day };
  }

  const recipients = (await store.listRecipients(day))
    .filter((r) => UUID.test(r.id) && r.email)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const dryRun = forceDryRun || !isSendEnabled(env);
  const siteUrl = siteUrlFrom(env);
  if (!siteUrl) throw new Error('TACTIC_QUIZ_SITE_URL is not set');

  if (dryRun) {
    for (const r of recipients) {
      const email = buildEmail({ day, signupId: r.id, siteUrl, totalDays });
      log(`[tactic-quiz email][dry-run] day ${day} -> ${redactEmail(r.email)} (signup ${shortId(r.id)}): "${email.subject}"`);
    }
    log(`[tactic-quiz email][dry-run] day ${day}: would send ${recipients.length} email(s); sending is off`);
    return { status: 'dry-run', day, count: recipients.length };
  }

  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
  if (!env.TACTIC_QUIZ_EMAIL_FROM) throw new Error('TACTIC_QUIZ_EMAIL_FROM is not set');

  let sent = 0;
  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    // Claim each (person, day) before sending: a row already there means
    // someone was emailed (or is being emailed) and is skipped. At most once.
    const claimed = new Set(await store.claimSends(day, recipients.slice(i, i + BATCH_SIZE).map((r) => r.id)));
    const chunk = recipients.slice(i, i + BATCH_SIZE).filter((r) => claimed.has(r.id));
    if (!chunk.length) continue;
    const payload = chunk.map((r) => {
      const email = buildEmail({ day, signupId: r.id, siteUrl, totalDays });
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
    });
    // The same people on the same day always give the same key, so a retry
    // after a half-finished run can't email anyone twice.
    const idempotencyKey = `tactic-quiz-day${day}-${crypto
      .createHash('sha256')
      .update(chunk.map((r) => r.id).join(','))
      .digest('hex')
      .slice(0, 40)}`;
    let results;
    try {
      results = await sendBatch(payload, idempotencyKey);
    } catch (err) {
      // Not sent: free the claims so the next run tries these people again.
      await store.releaseSends(day, chunk.map((r) => r.id));
      throw err;
    }
    try {
      await store.recordSends(
        day,
        chunk.map((r, j) => ({ signupId: r.id, resendId: (results && results[j] && results[j].id) || null }))
      );
    } catch (err) {
      // Sent and claimed; only the Resend ids are missing.
      log(`[tactic-quiz email] day ${day}: sent, but could not save the Resend ids: ${err.message}`);
    }
    sent += chunk.length;
    log(`[tactic-quiz email] day ${day}: sent ${chunk.length} email(s) (${sent}/${recipients.length})`);
  }
  return { status: 'sent', day, count: sent };
}

/** Supabase-backed store (service role, server only). */
function supabaseStore(sb) {
  return {
    async getStartDate() {
      const { data, error } = await sb.from('tactic_quiz_config').select('start_date').eq('id', true).maybeSingle();
      if (error) throw new Error(`config read failed: ${error.message}`);
      return (data && data.start_date) || null;
    },
    async listRecipients(day) {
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
        () => sb.from('tactic_quiz_signups').select('id, email').is('unsubscribed_at', null).eq('is_13_or_older', true).order('id'),
        'signups'
      );
      const sends = await all(() => sb.from('tactic_quiz_email_sends').select('signup_id').eq('day', day).order('signup_id'), 'sends');
      const done = new Set(sends.map((s) => s.signup_id));
      return signups.filter((s) => !done.has(s.id));
    },
    async claimSends(day, ids) {
      const { data, error } = await sb
        .from('tactic_quiz_email_sends')
        .upsert(
          ids.map((id) => ({ signup_id: id, day })),
          { onConflict: 'signup_id,day', ignoreDuplicates: true }
        )
        .select('signup_id');
      if (error) throw new Error(`send claim failed: ${error.message}`);
      return (data || []).map((r) => r.signup_id);
    },
    async releaseSends(day, ids) {
      const { error } = await sb.from('tactic_quiz_email_sends').delete().eq('day', day).in('signup_id', ids).is('resend_id', null);
      if (error) throw new Error(`send release failed: ${error.message}`);
    },
    async recordSends(day, rows) {
      for (const r of rows) {
        if (!r.resendId) continue;
        const { error } = await sb.from('tactic_quiz_email_sends').update({ resend_id: r.resendId }).eq('day', day).eq('signup_id', r.signupId);
        if (error) throw new Error(`send log write failed: ${error.message}`);
      }
    },
  };
}

/** Resend batch send. Errors never include the key. */
function resendBatchSender(apiKey, fetchImpl = fetch) {
  return async (emails, idempotencyKey) => {
    const res = await fetchImpl('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(emails),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Resend batch failed with status ${res.status}: ${(body && body.message) || 'no message'}`);
    return (body && body.data) || [];
  };
}

module.exports = {
  UUID,
  buildEmail,
  dayNumber,
  isSendEnabled,
  redactEmail,
  resendBatchSender,
  runDailyEmail,
  siteUrlFrom,
  settingsFrom,
  supabaseStore,
  testDateString,
};
