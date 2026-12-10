// Emails each person whose next day of the tactics quiz has opened (24 hours
// after they finished the day before). Called hourly by the GitHub Action
// (.github/workflows/tactic-quiz-reminders.yml) and daily by the Vercel cron
// (vercel.json; the Hobby plan allows no more), both with CRON_SECRET.
// Dry run unless TACTIC_QUIZ_EMAIL_ENABLED=true. ?dry_run=1 forces a dry run.
const { createClient } = require('@supabase/supabase-js');
const { resendBatchSender, resendSender, runReminders, scrub, supabaseStore } = require('../_lib/tacticQuizEmail');
// The page's key moments, so a day without all of its moments gets no email.
const moments = require('../../src/features/tacticQuiz/data/key-moments.json');

module.exports = async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    res.status(500).json({ error: 'CRON_SECRET is not set' });
    return;
  }
  if (req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const url = process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    res.status(500).json({ error: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set' });
    return;
  }
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  const forceDryRun = String((req.query && req.query.dry_run) || '') === '1';
  try {
    const result = await runReminders({
      env: process.env,
      store: supabaseStore(sb),
      sendBatch: process.env.RESEND_API_KEY ? resendBatchSender(process.env.RESEND_API_KEY) : null,
      sendOne: process.env.RESEND_API_KEY ? resendSender(process.env.RESEND_API_KEY) : null,
      forceDryRun,
      momentCount: moments.stories.length,
    });
    res.status(200).json(result);
  } catch (err) {
    const detail = scrub(err && err.message);
    console.error('[tactic-quiz email] failed:', detail);
    res.status(500).json({ error: 'daily email failed', detail });
  }
};
