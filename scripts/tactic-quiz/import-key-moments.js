#!/usr/bin/env node
/*
 * Builds src/features/tacticQuiz/data/key-moments.json for the browser test
 * from the app repo's Match Mode branch (read only, with `git show`):
 *
 *   1. the app's key moments: frontend/assets/match_mode/key_moments.json, in
 *      their `order`;
 *   2. then every candidate that tools/match_mode/stories/candidates/STATUS.md
 *      marks as passing both checks, by moment number.
 *
 * New passing candidates drop in by running this again; no code change.
 * Copy that names a club, player or kit is reworded through
 * scripts/tactic-quiz/neutral-copy.json; the import fails if any name is left.
 *
 * Usage:
 *   node scripts/tactic-quiz/import-key-moments.js [--repo <app repo>] [--ref <git ref>]
 * Defaults: --repo $BRAVOBALL_APP_REPO or /Users/jordan/Desktop/firstmate/projects/bravoball,
 *   --ref origin/feat/365-match-mode-puzzles (run `git -C <repo> fetch` first)
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const repo = arg('--repo', process.env.BRAVOBALL_APP_REPO || '/Users/jordan/Desktop/firstmate/projects/bravoball');
const ref = arg('--ref', 'origin/feat/365-match-mode-puzzles');
const root = path.join(__dirname, '..', '..');
const outFile = path.join(root, 'src', 'features', 'tacticQuiz', 'data', 'key-moments.json');

const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const show = (file) => git('show', `${ref}:${file}`);

// Ruled out by name, whatever STATUS.md says (retired there for good). km47
// and km72 were on this list until review round e1 passed them (2026-12-09).
const DENY = new Set(['km46', 'km63', 'km71', 'km73']);

// Names that must never reach the page are checked by hash (bannedNames.js),
// so they are not written in this repo.
const { findBanned, sha } = require('./bannedNames');

/**
 * Which candidates STATUS.md marks as passing both checks.
 *
 * STATUS.md is written in date order, so each moment's latest entry decides:
 * - A table row (columns found by header: Clip check, Reviewers, State)
 *   passes only with a passing clip check and passing reviewers (or "passed
 *   both checks"). Any "fail", "retired" or "rejected" in the row fails it;
 *   anything else ("waiting", "measured only") means not yet.
 * - A review-round sentence ("round c3 put km32, ... through the full gate:
 *   all ... match their clips ... reviewers") passes the moments it names, if
 *   nothing in it says failed. It never overrides an earlier failing row or
 *   "kmNN was left out": only a later passing table row can.
 * - "kmNN was left out" takes it out.
 */
function passingFromStatus(md) {
  const events = []; // [position, id, 'pass' | 'fail' | 'pending' | 'prose' | 'out']
  const lines = md.split('\n');
  let pos = 0;
  let cols = null;
  const lineAt = [];
  for (const line of lines) {
    lineAt.push(pos);
    pos += line.length + 1;
  }
  lines.forEach((line, n) => {
    if (!line.trim().startsWith('|')) {
      cols = cols && line.trim() === '' ? null : cols;
      return;
    }
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (/^moment$/i.test(cells[0] || '')) {
      const find = (re) => cells.findIndex((c) => re.test(c));
      cols = { clip: find(/^clip check/i), reviewers: find(/^reviewers/i), state: find(/^state/i) };
      return;
    }
    if (!/^km\d+$/.test(cells[0] || '')) return;
    // A row with no header above it: the first table's layout
    // (Moment | From | Frozen at | Title | Clip check | Reviewers | State).
    const c = cols || { clip: 4, reviewers: 5, state: 6 };
    const cell = (i) => (i >= 0 ? cells[i] || '' : '');
    const clip = cell(c.clip);
    const reviewers = cell(c.reviewers);
    const state = cell(c.state);
    const row = cells.join(' | ');
    let verdict = 'pending';
    if (/fail|retired|rejected/i.test(row)) verdict = 'fail';
    else if (/^pass\b/i.test(clip) && (/^pass\b/i.test(reviewers) || /passed both checks/i.test(state))) verdict = 'pass';
    events.push([lineAt[n], cells[0], verdict]);
  });

  // Prose only (table lines removed, so a table never merges into a sentence),
  // keeping each sentence's place in the file.
  // (blanked to the same length, so positions still match the file).
  const prose = lines.map((l) => (l.trim().startsWith('|') ? ' '.repeat(l.length) : l)).join('\n');
  let at = 0;
  for (const para of prose.split(/\n\s*\n/)) {
    const paraAt = prose.indexOf(para, at);
    at = paraAt + para.length;
    const flatPara = para.replace(/\s+/g, ' ');
    let offset = 0;
    for (const sentence of flatPara.split(/(?<=\.)\s/)) {
      const sAt = paraAt + offset;
      offset += sentence.length + 1;
      const m = sentence.match(/put ((?:km\d+[ ,and]*)+) through the full gate: all [^.]*?match their clips/i);
      if (m && /reviewers/i.test(sentence) && !/fail/i.test(sentence)) {
        for (const id of m[1].match(/km\d+/g)) events.push([sAt, id, 'prose']);
      }
      for (const o of sentence.matchAll(/\b(km\d+) was left out/gi)) events.push([sAt + o.index, o[1], 'out']);
    }
  }

  events.sort((a, b) => a[0] - b[0]);
  const state = new Map();
  for (const [, id, what] of events) {
    const now = state.get(id);
    if (what === 'prose') {
      if (now !== 'fail' && now !== 'out') state.set(id, 'pass');
    } else {
      state.set(id, what);
    }
  }
  return [...state]
    .filter(([id, v]) => v === 'pass' && !DENY.has(id))
    .map(([id]) => id)
    .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** Only what the page draws or shows; author notes and measurement logs stay behind. */
function webStory(s) {
  return {
    id: s.id,
    role: s.role,
    title: s.title,
    difficulty: s.difficulty,
    question: s.question,
    you: s.you,
    facing: s.facing || {},
    ball: s.ball,
    players: s.players.map((p) => pick(p, ['id', 'side', 'x', 'y', 'gk', 'est'])),
    options: s.options.map((o) => pick(o, ['id', 'label', 'icon', 'arrow', 'shade', 'why'])),
    answer: s.answer,
    lesson: s.lesson,
    explanation: s.explanation,
    realPlay: s.realPlay,
    runIn: pick(s.runIn, ['from', 'tracks', 'ball', 'steps']),
    reveal: {
      ...pick(s.reveal, ['end', 'tracks', 'ball', 'slowmo', 'steps', 'imaginedFrom']),
      // No words on the pitch (the app's rule), so beat text is left out.
      beats: (s.reveal.beats || []).map((b) => {
        const { text, label, labelSide, ...rest } = b;
        return rest;
      }),
    },
    camera: s.camera || {},
    tags: (s.tags || []).map((t) => pick(t, ['target', 'text'])),
    bravo: s.bravo || {},
    measured: s.motion === 'measured',
    source: pick(s.source, ['url', 'clipFrom', 'videoAttacksLeft']),
  };
}

function strings(o, p = '', out = []) {
  if (typeof o === 'string') out.push([p, o]);
  else if (Array.isArray(o)) o.forEach((v, i) => strings(v, `${p}[${i}]`, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) strings(v, p ? `${p}.${k}` : k, out);
  return out;
}

/** Applies neutral-copy.json entries: { field: "options[2].why", originalSha256, text }. */
function reword(story, rules, problems) {
  const out = JSON.parse(JSON.stringify(story));
  for (const rule of rules || []) {
    const keys = rule.field.match(/[^.[\]]+/g);
    let holder = out;
    for (const k of keys.slice(0, -1)) holder = holder == null ? undefined : holder[/^\d+$/.test(k) ? Number(k) : k];
    const last = keys[keys.length - 1];
    const current = holder == null ? undefined : holder[last];
    if (typeof current !== 'string' || sha(current) !== rule.originalSha256) {
      problems.push(`${story.id}: reword entry for ${rule.field} no longer matches the app's line; check it and update neutral-copy.json`);
      continue;
    }
    holder[last] = rule.text;
  }
  return out;
}

function main() {
  const commit = git('rev-parse', '--short', ref).trim();
  const sourceNote = JSON.parse(show('frontend/assets/match_mode/puzzles.json')).source;
  const app = JSON.parse(show('frontend/assets/match_mode/key_moments.json')).stories.sort((a, b) => a.order - b.order);
  const status = show('tools/match_mode/stories/candidates/STATUS.md');
  const candidateFiles = git('ls-tree', '--name-only', ref, 'tools/match_mode/stories/candidates/')
    .split('\n')
    .filter((f) => /\/km\d+-cand\.json$/.test(f));
  const inApp = new Set(app.map((s) => s.id.match(/^km\d+/)[0]));
  const passing = passingFromStatus(status).filter((id) => !inApp.has(id));
  const candidates = [];
  for (const id of passing) {
    const file = candidateFiles.find((f) => f.endsWith(`/${id}-cand.json`));
    if (!file) throw new Error(`${id} passes in STATUS.md but has no ${id}-cand.json`);
    candidates.push(JSON.parse(show(file)));
  }

  const neutral = JSON.parse(fs.readFileSync(path.join(__dirname, 'neutral-copy.json'), 'utf8')).stories;
  const problems = [];
  const stories = [...app, ...candidates].map((s) => reword(webStory(s), neutral[s.id], problems));
  for (const name of findBanned(sourceNote)) problems.push(`source note: a banned name ("${name}")`);
  if (/[\u2013\u2014]/.test(sourceNote)) problems.push('source note: em or en dash');
  for (const s of stories) {
    for (const [p, v] of strings(s)) {
      for (const name of findBanned(v)) problems.push(`${s.id}: a banned name ("${name}") in ${p}: ${v}`);
      if (/[\u2013\u2014]/.test(v)) problems.push(`${s.id}: em or en dash in ${p}: ${v}`);
    }
    if (s.options.length !== 4 || !s.options.some((o) => o.id === s.answer)) problems.push(`${s.id}: needs 4 options incl. the answer`);
  }
  if (problems.length) {
    console.error('Import stopped. Fix these (reword in scripts/tactic-quiz/neutral-copy.json):');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }

  const out = {
    note: `Generated by scripts/tactic-quiz/import-key-moments.js from ${ref} (${commit}). Do not edit by hand.`,
    source: sourceNote,
    stories,
  };
  fs.writeFileSync(outFile, JSON.stringify(out) + '\n');
  console.log(`${stories.length} key moments: ${app.length} from the app, ${candidates.length} passing candidates (${passing.join(', ')})`);
  console.log(`wrote ${path.relative(root, outFile)} (${Math.round(fs.statSync(outFile).size / 1024)} KB)`);
}

if (require.main === module) main();
module.exports = { passingFromStatus };
