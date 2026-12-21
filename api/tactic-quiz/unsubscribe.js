// Stops the tactics quiz reminders for one signup.
// GET shows a confirm button (so link scanners can't unsubscribe anyone);
// POST (the button, or a mail app's one-click List-Unsubscribe) does it.
const { createClient } = require('@supabase/supabase-js');
const { UUID } = require('../_lib/tacticQuizEmail');

function page(title, body, form) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:Poppins,Arial,sans-serif;max-width:420px;margin:15vh auto;padding:0 24px;text-align:center;color:#2b2b33">
<h1 style="font-size:24px">${title}</h1><p style="font-size:16px;line-height:1.5">${body}</p>${form || ''}</body></html>`;
}

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.u) || '');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!UUID.test(id)) {
    res.status(400).send(page('Link not valid', 'This unsubscribe link is not valid.'));
    return;
  }
  if (req.method === 'GET') {
    const form = `<form method="POST" action="/api/tactic-quiz/unsubscribe?u=${id}"><button type="submit" style="font:inherit;font-weight:700;padding:14px 26px;border:0;border-radius:16px;background:#70d412;color:#fff;cursor:pointer">Stop the emails</button></form>`;
    res.status(200).send(page('Stop the tactics test emails?', 'You will not get any more reminders for this test.', form));
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).send(page('Not allowed', 'Use the button on the unsubscribe page.'));
    return;
  }
  const url = process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    res.status(500).send(page('Something went wrong', 'Please try again later.'));
    return;
  }
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { error } = await sb
    .from('tactic_quiz_signups')
    .update({ unsubscribed_at: new Date().toISOString() })
    .eq('id', id)
    .is('unsubscribed_at', null);
  if (error) {
    console.error('[tactic-quiz unsubscribe] failed:', error.message);
    res.status(500).send(page('Something went wrong', 'Please try again later.'));
    return;
  }
  res.status(200).send(page("You're unsubscribed", 'You will not get any more emails for the tactics test.'));
};
