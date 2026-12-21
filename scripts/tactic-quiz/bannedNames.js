// Finds club, player, coach and data-provider names in text without the names
// being written anywhere in this repo: banned-names.json holds only SHA-256
// hashes of the lower-case names (one or two words). Used by the key-moment
// importer and by the tests.
const crypto = require('crypto');
const { hashes } = require('./banned-names.json');

const sha = (s) => crypto.createHash('sha256').update(String(s).normalize('NFC')).digest('hex');

/** Every word, and every pair of neighbouring words, in `text`, lower case. */
function candidates(text) {
  const words = String(text).toLowerCase().normalize('NFC').match(/[\p{L}]+/gu) || [];
  const out = new Set(words);
  for (let i = 0; i + 1 < words.length; i++) out.add(`${words[i]} ${words[i + 1]}`);
  return out;
}

/** A finder for a list of hashes (the real list, or a made-up one in tests). */
function makeFinder(list) {
  const set = new Set(list);
  return (text) => [...candidates(text)].filter((c) => set.has(sha(c)));
}

/** The banned names found in `text` (empty when clean). */
const findBanned = makeFinder(hashes);

module.exports = { findBanned, makeFinder, sha };
