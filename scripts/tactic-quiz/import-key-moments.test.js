// Run: npm run test:api
const test = require('node:test');
const assert = require('node:assert/strict');
const { passingFromStatus } = require('./import-key-moments');
const { findBanned, makeFinder, sha } = require('./bannedNames');

const STATUS = `
| Moment | From | Frozen at (video s) | Title | Clip check | Reviewers | State |
|---|---|---|---|---|---|---|
| km32 | c004 | 2862.6 | Find the free man | pass | pass (median 9 on every axis) | **passed both checks**; not yet added |
| km47 | c023 | 1482.5 | Draw two, release | pass | failed: illustration 8 | being fixed |
| km34 | c006 | 1877.8 | Feed the wide runner | pass | not run | written, waiting for reviewers |
| km46 | c022 | 774.6 | Skip the midfield | fails: 2 far players | not run | re-measuring |
| km80 | z001 | 100.0 | A new one | pass | pass (median 9) | **passed both checks** |
| km81 | z002 | 200.0 | Not yet | pass | not run | written, waiting for reviewers |

## Update: review round c3

With fades cleared, round c3 put km32, km34, km47 and km36 through the full gate: all four match their clips,
pass the app's layout tests and get a median of 9 from five blind reviewers. km47 was left out (a dot half cut off).
`;

test('reads passing candidates from the table and from review-round notes', () => {
  assert.deepEqual(passingFromStatus(STATUS), ['km32', 'km34', 'km36', 'km80']);
});

test('a failing table row, or a note that mentions a failure, never passes', () => {
  const md =
    STATUS +
    '\n| km90 | z9 | 1.0 | X | pass | failed: crowded dots | fixing |\n' +
    '\nRound c5 put km90 and km91 through the full gate: all match their clips and five blind reviewers passed them.' +
    ' Round c6 put km92 through the full gate: all match their clips; km92 failed the reviewers.';
  const out = passingFromStatus(md);
  assert.ok(out.includes('km91'));
  assert.ok(!out.includes('km90'));
  assert.ok(!out.includes('km92'));
});

test('the latest entry decides: a later round can pass a moment that failed before, and undo a pass', () => {
  const md =
    STATUS +
    `
## Update: review round e1

| Moment | Title | Clip check | Reviewers (round e1) | State |
|---|---|---|---|---|
| km47 | Draw two, release | pass | pass (median 9 on every axis, 5 reviewers) | **passed both checks** |
| km90 | New one | pass | pass (median 9 on every axis, 5 reviewers) | **passed both checks** |
| km34 | Feed the wide runner | pass | failed: accuracy median 8 | fix, then re-review |
| km93 | Waiting | pass | incomplete: 4 of 5 reviews | waiting for reviewers |
| km94 | Gone | pass with one hand fix | - | retired: too many estimated players |
`;
  const out = passingFromStatus(md);
  // km47 failed and was left out earlier; round e1's passing row wins.
  assert.ok(out.includes('km47'));
  assert.ok(out.includes('km90'));
  // km34 passed in round c3, then failed in e1.
  assert.ok(!out.includes('km34'));
  assert.ok(!out.includes('km93'));
  assert.ok(!out.includes('km94'));
  // A prose round never overrides an earlier failing row.
  const prose = md + '\nRound e2 put km34 through the full gate: all match their clips and five blind reviewers passed it.';
  assert.ok(!passingFromStatus(prose).includes('km34'));
});

test('ruled-out moments never pass, whatever the notes say', () => {
  const md = STATUS + '\nround c4 put km46, km63 and km71 through the full gate: all three match their clips.';
  const out = passingFromStatus(md);
  for (const id of ['km46', 'km63', 'km71', 'km47', 'km81']) assert.ok(!out.includes(id), id);
});

test('names are found by hash, as whole words or word pairs', () => {
  // A made-up club, so no real name is written here.
  const find = makeFinder([sha('zorbatown'), sha('red rovers')]);
  assert.deepEqual(find('The break stalls and Zorbatown get men back.'), ['zorbatown']);
  assert.deepEqual(find('That one runs into Red Rovers.'), ['red rovers']);
  assert.deepEqual(find('zorbatowns and rovers'), []);
  assert.deepEqual(findBanned('opacity and velocity: their defender backs off'), []);
});
