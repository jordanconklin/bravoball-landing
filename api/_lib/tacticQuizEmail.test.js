// Run: npm run test:api  (node's built-in test runner)
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEmail, dayNumber, redactEmail, runDailyEmail } = require('./tacticQuizEmail');

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

function fakeStore({ start = '2026-12-14', recipients = [], sent = new Set() } = {}) {
  const recorded = [];
  return {
    recorded,
    sent,
    async getStartDate() {
      return start;
    },
    async listRecipients(day) {
      return recipients.filter((r) => !sent.has(`${r.id}:${day}`));
    },
    async claimSends(day, ids) {
      const fresh = ids.filter((id) => !sent.has(`${id}:${day}`));
      for (const id of fresh) sent.add(`${id}:${day}`);
      return fresh;
    },
    async releaseSends(day, ids) {
      for (const id of ids) sent.delete(`${id}:${day}`);
    },
    async recordSends(day, rows) {
      for (const r of rows) recorded.push({ day, ...r });
    },
  };
}

const people = [
  { id: ID1, email: 'jordan.player@example.com' },
  { id: ID2, email: 'sam@school.org' },
];
const baseEnv = { TACTIC_QUIZ_SITE_URL: 'https://example.test' };

test('dayNumber counts the start date as day 1', () => {
  assert.equal(dayNumber('2026-12-14', '2026-12-14'), 1);
  assert.equal(dayNumber('2026-12-14', '2026-12-15'), 2);
  assert.equal(dayNumber('2026-12-14', '2026-12-20'), 7);
  assert.equal(dayNumber('2026-12-14', '2026-12-13'), 0);
});

test('redactEmail never shows the address', () => {
  assert.equal(redactEmail('jordan.player@example.com'), 'j***@e***.com');
  assert.equal(redactEmail('broken'), '***');
});

test('default is a dry run: nothing sent, emails redacted in logs', async () => {
  const store = fakeStore({ recipients: people });
  const logs = [];
  let calls = 0;
  const result = await runDailyEmail({
    env: { ...baseEnv, RESEND_API_KEY: 're_test_should_not_be_used' },
    now: new Date('2026-12-15T13:00:00Z'),
    store,
    sendBatch: async () => {
      calls++;
      return [];
    },
    log: (l) => logs.push(l),
  });
  assert.deepEqual(result, { status: 'dry-run', day: 2, count: 2 });
  assert.equal(calls, 0);
  assert.equal(store.recorded.length, 0);
  assert.equal(store.sent.size, 0);
  const all = logs.join('\n');
  assert.ok(!all.includes('jordan.player@example.com'));
  assert.ok(!all.includes('sam@school.org'));
  assert.ok(!all.includes('re_test_should_not_be_used'));
  assert.ok(all.includes('j***@e***.com'));
  assert.ok(all.includes('Day 2 is ready'));
});

test('any flag value other than "true" stays a dry run', async () => {
  for (const flag of ['1', 'TRUE', 'yes', '']) {
    let calls = 0;
    const result = await runDailyEmail({
      env: { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: flag, RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' },
      now: new Date('2026-12-14T13:00:00Z'),
      store: fakeStore({ recipients: people }),
      sendBatch: async () => {
        calls++;
        return [];
      },
      log: () => {},
    });
    assert.equal(result.status, 'dry-run', `flag ${flag}`);
    assert.equal(calls, 0);
  }
});

test('forceDryRun wins over the enabled flag', async () => {
  let calls = 0;
  const result = await runDailyEmail({
    env: { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' },
    now: new Date('2026-12-14T13:00:00Z'),
    store: fakeStore({ recipients: people }),
    sendBatch: async () => {
      calls++;
      return [];
    },
    log: () => {},
    forceDryRun: true,
  });
  assert.equal(result.status, 'dry-run');
  assert.equal(calls, 0);
});

test('when enabled it sends once per person per day, even if the cron retries', async () => {
  const store = fakeStore({ recipients: people });
  const batches = [];
  const env = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'Bravo <bravo@example.test>' };
  const run = () =>
    runDailyEmail({
      env,
      now: new Date('2026-12-14T13:00:00Z'),
      store,
      sendBatch: async (emails, key) => {
        batches.push({ emails, key });
        return emails.map((_, i) => ({ id: `re_${i}` }));
      },
      log: () => {},
    });
  assert.deepEqual(await run(), { status: 'sent', day: 1, count: 2 });
  assert.deepEqual(await run(), { status: 'sent', day: 1, count: 0 });
  assert.equal(batches.length, 1);
  const [first] = batches[0].emails;
  assert.deepEqual(first.to, ['jordan.player@example.com']);
  assert.equal(first.subject, 'The tactics test starts today');
  assert.ok(first.html.includes(`u=${ID1}`));
  assert.ok(first.headers['List-Unsubscribe'].includes(`/api/tactic-quiz/unsubscribe?u=${ID1}`));
  assert.equal(store.recorded.length, 2);
  assert.match(batches[0].key, /^tactic-quiz-day1-/);
});

test('enabled without a Resend key or sender fails loudly instead of sending', async () => {
  await assert.rejects(
    runDailyEmail({
      env: { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true' },
      now: new Date('2026-12-14T13:00:00Z'),
      store: fakeStore({ recipients: people }),
      sendBatch: async () => [],
      log: () => {},
    }),
    /RESEND_API_KEY/
  );
});

test('outside the 7 days, or before a start date, nobody is emailed', async () => {
  const send = async () => {
    throw new Error('should not send');
  };
  const env = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' };
  const before = await runDailyEmail({ env, now: new Date('2026-12-13T13:00:00Z'), store: fakeStore({ recipients: people }), sendBatch: send, log: () => {} });
  assert.equal(before.status, 'outside-test');
  const after = await runDailyEmail({ env, now: new Date('2026-12-21T13:00:00Z'), store: fakeStore({ recipients: people }), sendBatch: send, log: () => {} });
  assert.equal(after.status, 'outside-test');
  const none = await runDailyEmail({ env, store: fakeStore({ start: null, recipients: people }), sendBatch: send, log: () => {} });
  assert.equal(none.status, 'not-started');
});

test('email copy has no em or en dashes and links the right day', () => {
  for (let day = 1; day <= 7; day++) {
    const e = buildEmail({ day, signupId: ID1, siteUrl: 'https://example.test' });
    for (const s of [e.subject, e.text, e.html]) assert.ok(!/[\u2013\u2014]/.test(s), `day ${day}`);
    assert.ok(e.link.startsWith('https://example.test/tactic-2d-quiz?'));
    assert.ok(e.link.includes(`utm_content=day${day}`));
  }
});

test('the day follows the test clock (New York), not UTC', async () => {
  // 03:00 UTC on Dec 15 is still Dec 14 in New York: day 1, not day 2.
  const result = await runDailyEmail({
    env: baseEnv,
    now: new Date('2026-12-15T03:00:00Z'),
    store: fakeStore({ recipients: people }),
    sendBatch: async () => [],
    log: () => {},
  });
  assert.equal(result.day, 1);
});

test('a day with no key moments yet sends nothing', async () => {
  const env = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' };
  const send = async () => {
    throw new Error('should not send');
  };
  // 20 moments at 5 a day cover days 1 to 4; day 5 has none.
  const day5 = await runDailyEmail({ env, now: new Date('2026-12-18T13:00:00Z'), store: fakeStore({ recipients: people }), sendBatch: send, log: () => {}, momentCount: 20 });
  assert.deepEqual(day5, { status: 'no-moments', day: 5 });
  // 18 moments: day 4 is short of its 5, so it is "coming soon" too.
  const day4 = await runDailyEmail({ env, now: new Date('2026-12-17T13:00:00Z'), store: fakeStore({ recipients: people }), sendBatch: send, log: () => {}, momentCount: 18 });
  assert.deepEqual(day4, { status: 'no-moments', day: 4 });
});

test('the idempotency key is the same for the same people in any order', async () => {
  const keys = [];
  const env = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' };
  for (const order of [people, [...people].reverse()]) {
    await runDailyEmail({
      env,
      now: new Date('2026-12-14T13:00:00Z'),
      store: fakeStore({ recipients: order }),
      sendBatch: async (emails, key) => {
        keys.push(key);
        return [];
      },
      log: () => {},
    });
  }
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
});

test('a failed send frees its claims; someone already claimed is never emailed again', async () => {
  const env = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' };
  const store = fakeStore({ recipients: people });
  await assert.rejects(
    runDailyEmail({ env, now: new Date('2026-12-14T13:00:00Z'), store, sendBatch: async () => { throw new Error('Resend down'); }, log: () => {} }),
    /Resend down/
  );
  assert.equal(store.sent.size, 0);
  // Another run (e.g. a concurrent one) claimed ID1 first: only ID2 is sent.
  store.sent.add(`${ID1}:1`);
  const to = [];
  await runDailyEmail({ env, now: new Date('2026-12-14T13:00:00Z'), store, sendBatch: async (emails) => { to.push(...emails.map((e) => e.to[0])); return []; }, log: () => {} });
  assert.deepEqual(to, ['sam@school.org']);
});
