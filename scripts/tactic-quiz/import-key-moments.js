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

// Moments the CTO ruled out by name, whatever STATUS.md says later.
const DENY = new Set(['km46', 'km47', 'km63', 'km71', 'km72', 'km73']);

// Names that must never reach the page are checked by hash (bannedNames.js),
// so they are not written in this repo.
const { findBanned, sha } = require('./bannedNames');

/** Which candidates STATUS.md marks as passing both checks. */
function passingFromStatus(md) {
  const pass = new Set();
  const out = new Set();
  const failed = new Set();
  // Table rows: | kmNN | from | frozen | title | clip check | reviewers | state |
  for (const line of md.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 8 || !/^km\d+$/.test(cells[1])) continue;
    const [, id, , , , clip, reviewers, state] = cells;
    const clipOk = /^pass\b/i.test(clip);
    const reviewOk = /^pass\b/i.test(reviewers) || /passed both checks/i.test(state);
    if (/fail/i.test(clip) || /fail/i.test(reviewers) || /fail/i.test(state)) failed.add(id);
    else if (clipOk && reviewOk) pass.add(id);
  }
  // Review rounds written as prose, one sentence: "round c3 put km32, km34 ...
  // and km67 through the full gate: all ten match their clips, ... from five
  // blind reviewers." Both checks must be named, nothing in it may say failed,
  // and "kmNN was left out" (or a failing table row) always wins.
  const prose = md
    .split('\n')
    .filter((line) => !line.trim().startsWith('|'))
    .join('\n');
  const flat = prose.replace(/\s+/g, ' ');
  const sentences = prose.split(/\n\s*\n/).flatMap((para) => para.replace(/\s+/g, ' ').split(/(?<=\.)\s/));
  for (const sentence of sentences) {
    const m = sentence.match(/put ((?:km\d+[ ,and]*)+) through the full gate: all [^.]*?match their clips/i);
    if (!m || !/reviewers/i.test(sentence) || /fail/i.test(sentence)) continue;
    for (const id of m[1].match(/km\d+/g)) pass.add(id);
  }
  for (const m of flat.matchAll(/\b(km\d+) was left out/gi)) out.add(m[1]);
  return [...pass]
    .filter((id) => !out.has(id) && !failed.has(id) && !DENY.has(id))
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
