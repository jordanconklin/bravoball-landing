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
