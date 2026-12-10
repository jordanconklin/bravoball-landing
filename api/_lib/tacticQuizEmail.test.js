// Run: npm run test:api  (node's built-in test runner)
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEmail, dayNumber, isSendableAddress, redactEmail, resendSender, runDailyEmail } = require('./tacticQuizEmail');

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';

// sent: the claimed (signup, day) rows; status: their status.
function fakeStore({ start = '2026-12-14', recipients = [], sent = new Set() } = {}) {
  const recorded = [];
  const status = new Map();
  return {
    recorded,
    sent,
    status,
    async getStartDate() {
      return start;
    },
    async listRecipients(day) {
      return recipients.filter((r) => !sent.has(`${r.id}:${day}`));
    },
    async claimSends(day, ids) {
      const fresh = ids.filter((id) => !sent.has(`${id}:${day}`));
      for (const id of fresh) {
        sent.add(`${id}:${day}`);
        status.set(`${id}:${day}`, 'claimed');
      }
      return fresh;
    },
    async releaseSends(day, ids) {
      for (const id of ids) {
        if (status.get(`${id}:${day}`) !== 'claimed') continue;
        sent.delete(`${id}:${day}`);
        status.delete(`${id}:${day}`);
      }
    },
    async markSends(day, rows) {
      for (const r of rows) {
        recorded.push({ day, ...r });
        status.set(`${r.signupId}:${day}`, r.status);
      }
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
  assert.deepEqual(result, { status: 'dry-run', day: 2, count: 2, skipped: 0 });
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
      sendOne: async () => {
        throw new Error('should batch');
      },
      log: () => {},
    });
  assert.deepEqual(await run(), { status: 'sent', day: 1, count: 2, skipped: 0 });
  assert.deepEqual(await run(), { status: 'sent', day: 1, count: 0, skipped: 0 });
  assert.equal(batches.length, 1);
  const [first] = batches[0].emails;
  assert.deepEqual(first.to, ['jordan.player@example.com']);
  assert.equal(first.subject, 'The tactics test starts today');
  // The play link carries no signup id (a forwarded email must not either);
  // only the unsubscribe link does.
  const playLink = first.text.match(/Play Day 1: (\S+)/)[1];
  assert.ok(!playLink.includes(ID1));
  assert.ok(!/[?&]u=/.test(playLink));
  assert.ok(first.headers['List-Unsubscribe'].includes(`/api/tactic-quiz/unsubscribe?u=${ID1}`));
  assert.equal(store.recorded.length, 2);
  assert.ok(store.recorded.every((r) => r.status === 'sent'));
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
      sendOne: async () => ({}),
      log: () => {},
    });
  }
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
});

const sendEnv = { ...baseEnv, TACTIC_QUIZ_EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k', TACTIC_QUIZ_EMAIL_FROM: 'a@b.c' };
const DAY1 = new Date('2026-12-14T13:00:00Z');
const httpError = (status) => Object.assign(new Error(`Resend failed with status ${status}`), { status });

test('a refused send frees its claims; someone already claimed is never emailed again', async () => {
  const store = fakeStore({ recipients: people });
  await assert.rejects(
    runDailyEmail({ env: sendEnv, now: DAY1, store, sendBatch: async () => { throw httpError(403); }, sendOne: async () => ({}), log: () => {}, retryMs: 0 }),
    /403/
  );
  assert.equal(store.sent.size, 0);
  // Another run (e.g. a concurrent one) claimed ID1 first: only ID2 is sent.
  store.sent.add(`${ID1}:1`);
  const to = [];
  await runDailyEmail({ env: sendEnv, now: DAY1, store, sendBatch: async (emails) => { to.push(...emails.map((e) => e.to[0])); return []; }, sendOne: async () => ({}), log: () => {} });
  assert.deepEqual(to, ['sam@school.org']);
});

test('one bad address only skips that person: the batch falls back to one at a time', async () => {
  const recipients = [...people, { id: ID3, email: 'typo@gmial.con' }];
  const store = fakeStore({ recipients });
  const logs = [];
  const single = [];
  let batchCalls = 0;
  const result = await runDailyEmail({
    env: sendEnv,
    now: DAY1,
    store,
    // Resend refuses the whole batch if any address is bad.
    sendBatch: async () => {
      batchCalls++;
      throw httpError(422);
    },
    sendOne: async (email, key) => {
      single.push({ to: email.to[0], key });
      if (email.to[0] === 'typo@gmial.con') throw httpError(422);
      return { id: `re_${single.length}` };
    },
    log: (l) => logs.push(l),
    pauseMs: 0,
  });
  assert.equal(batchCalls, 1);
  assert.deepEqual(result, { status: 'sent', day: 1, count: 2, skipped: 1 });
  assert.deepEqual(single.map((s) => s.to), ['jordan.player@example.com', 'sam@school.org', 'typo@gmial.con']);
  // Each single send has its own key: this person, this day.
  assert.deepEqual(single.map((s) => s.key), [`tactic-quiz-day1-${ID1}`, `tactic-quiz-day1-${ID2}`, `tactic-quiz-day1-${ID3}`]);
  assert.equal(store.status.get(`${ID1}:1`), 'sent');
  assert.equal(store.status.get(`${ID3}:1`), 'failed');
  const all = logs.join('\n');
  assert.ok(!all.includes('typo@gmial.con'));
  assert.ok(all.includes('t***@g***.con'));
  // The next run sends nobody again, the bad address included.
  const again = await runDailyEmail({ env: sendEnv, now: DAY1, store, sendBatch: async () => { throw new Error('no'); }, sendOne: async () => { throw new Error('no'); }, log: () => {} });
  assert.equal(again.count, 0);
});

test('an address that cannot work is skipped before Resend sees it', async () => {
  const recipients = [...people, { id: ID3, email: 'Name <x@y.z>, other@evil.test' }];
  const store = fakeStore({ recipients });
  const batches = [];
  const logs = [];
  const result = await runDailyEmail({
    env: sendEnv,
    now: DAY1,
    store,
    sendBatch: async (emails) => {
      batches.push(emails.map((e) => e.to[0]));
      return emails.map(() => ({ id: 're_x' }));
    },
    sendOne: async () => {
      throw new Error('should batch');
    },
    log: (l) => logs.push(l),
  });
  assert.deepEqual(batches, [['jordan.player@example.com', 'sam@school.org']]);
  assert.deepEqual(result, { status: 'sent', day: 1, count: 2, skipped: 1 });
  assert.equal(store.status.get(`${ID3}:1`), 'failed');
  assert.ok(!logs.join('\n').includes('other@evil.test'));
  assert.equal(isSendableAddress('sam@school.org'), true);
  assert.equal(isSendableAddress('a@b.c, d@e.f'), false);
});

test('a timeout after Resend may have sent keeps the claims: a re-run never double sends', async () => {
  const store = fakeStore({ recipients: people });
  // No .status: no answer (timeout, dropped connection). It may have gone out.
  await assert.rejects(
    runDailyEmail({ env: sendEnv, now: DAY1, store, sendBatch: async () => { throw new Error('Resend did not answer'); }, sendOne: async () => ({}), log: () => {} }),
    /did not answer/
  );
  assert.equal(store.status.get(`${ID1}:1`), 'unknown');
  assert.equal(store.status.get(`${ID2}:1`), 'unknown');
  // A 5xx is just as unclear.
  const store5 = fakeStore({ recipients: people });
  await assert.rejects(runDailyEmail({ env: sendEnv, now: DAY1, store: store5, sendBatch: async () => { throw httpError(502); }, sendOne: async () => ({}), log: () => {} }));
  assert.equal(store5.status.get(`${ID1}:1`), 'unknown');
  // Re-run the same day, e.g. with one more signup: only the new person is sent.
  const more = fakeStore({ recipients: [...people, { id: ID3, email: 'new@example.com' }], sent: store.sent });
  const to = [];
  const result = await runDailyEmail({ env: sendEnv, now: DAY1, store: more, sendBatch: async (emails) => { to.push(...emails.map((e) => e.to[0])); return []; }, sendOne: async () => ({}), log: () => {} });
  assert.deepEqual(to, ['new@example.com']);
  assert.equal(result.count, 1);
});

test('one at a time: an unclear answer is not retried, a rate limit waits, a key problem stops and frees the rest', async () => {
  const recipients = [...people, { id: ID3, email: 'new@example.com' }];
  // 1) unclear for ID1, rate limited once for ID2, fine for ID3
  const store = fakeStore({ recipients });
  const tries = new Map();
  const result = await runDailyEmail({
    env: sendEnv,
    now: DAY1,
    store,
    sendBatch: async () => { throw httpError(400); },
    sendOne: async (email) => {
      const to = email.to[0];
      tries.set(to, (tries.get(to) || 0) + 1);
      if (to === 'jordan.player@example.com') throw new Error('Resend did not answer');
      if (to === 'sam@school.org' && tries.get(to) === 1) throw httpError(429);
      return { id: 're_ok' };
    },
    log: () => {},
    pauseMs: 0,
    retryMs: 0,
  });
  assert.deepEqual(result, { status: 'sent', day: 1, count: 2, skipped: 1 });
  assert.equal(tries.get('jordan.player@example.com'), 1);
  assert.equal(tries.get('sam@school.org'), 2);
  assert.equal(store.status.get(`${ID1}:1`), 'unknown');
  assert.equal(store.status.get(`${ID2}:1`), 'sent');
  // 2) the sending domain is refused (403) on the second person: stop, and
  // free that person and everyone after; the first stays sent.
  const store2 = fakeStore({ recipients });
  let n = 0;
  await assert.rejects(
    runDailyEmail({
      env: sendEnv,
      now: DAY1,
      store: store2,
      sendBatch: async () => { throw httpError(422); },
      sendOne: async () => {
        n++;
        if (n === 2) throw httpError(403);
        return { id: 're_ok' };
      },
      log: () => {},
      pauseMs: 0,
    }),
    /403/
  );
  assert.equal(store2.status.get(`${ID1}:1`), 'sent');
  assert.equal(store2.sent.has(`${ID2}:1`), false);
  assert.equal(store2.sent.has(`${ID3}:1`), false);
});

test('the Resend sender sets the status on refusals and never logs an address', async () => {
  const refuse = async () => ({ ok: false, status: 422, json: async () => ({ message: 'Invalid `to` field: typo@gmial.con' }) });
  const send = resendSender('re_secret', refuse);
  const err = await send({ to: ['typo@gmial.con'] }, 'k').catch((e) => e);
  assert.equal(err.status, 422);
  assert.ok(!err.message.includes('typo@gmial.con'));
  assert.ok(!err.message.includes('re_secret'));
  const timeout = resendSender('re_secret', async () => { throw new Error('The operation was aborted due to timeout'); });
  const err2 = await timeout({}, 'k').catch((e) => e);
  assert.equal(err2.status, undefined);
  let sentKey;
  const ok = resendSender('re_secret', async (url, init) => {
    sentKey = init.headers['Idempotency-Key'];
    assert.equal(url, 'https://api.resend.com/emails');
    return { ok: true, status: 200, json: async () => ({ id: 're_1' }) };
  });
  assert.deepEqual(await ok({}, `tactic-quiz-day1-${ID1}`), { id: 're_1' });
  assert.equal(sentKey, `tactic-quiz-day1-${ID1}`);
});
