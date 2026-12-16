// Writes server/dossier-files.mjs: one packed private file per guest, as the live site serves them.
//
//   VELVET_PRIVATE_FILE=/path/to/guests.json node tools/pack-private.mjs
//
// The source (the hosts' full private records) stays outside the repository. Only what a dossier
// shows is packed. By the hosts' decision of 16 December 2026 the packed files are kept in this
// public repository; they are compressed, not encrypted, and must not be described as protected.
// This script prints names and sizes only, never a file's contents.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isComplete, pack, project, unpack } from '../server/dossier-core.mjs';

const source = process.env.VELVET_PRIVATE_FILE && resolve(process.env.VELVET_PRIVATE_FILE);
if (!source || !existsSync(source)) {
  console.log('Usage: VELVET_PRIVATE_FILE=<private records> node tools/pack-private.mjs');
  process.exit(1);
}
if (source.startsWith(resolve('.') + '/')) {
  console.log('Refused: keep the full private records outside the repository.');
  process.exit(1);
}
const register = JSON.parse(readFileSync('src/content/guests.json', 'utf8')).guests;
const records = JSON.parse(readFileSync(source, 'utf8')).guests;
const out = {};
for (const guest of register) {
  const record = records.find((r) => r.slug === guest.slug);
  const file = record && project(record);
  if (!isComplete(file)) {
    console.log(`Stopped: no complete file for ${guest.guest}. Nothing was written.`);
    process.exit(1);
  }
  const value = pack(file);
  if (JSON.stringify(unpack(value)) !== JSON.stringify(file)) throw new Error('A packed file did not survive the round trip.');
  out[guest.slug] = value;
}
const lines = [
  "// The private half of each dossier, one packed file per guest. Written by tools/pack-private.mjs.",
  "// Do not edit by hand, and do not unpack out of curiosity: these are the players' secrets.",
  "// Served one at a time by netlify/functions/dossier.mjs when a guest confirms a dossier is theirs.",
  "// Compressed, not encrypted. Kept here by the hosts' decision of 16 December 2026 (docs/PRIVATE-FILES.md).",
  'export default {',
  ...Object.entries(out).map(([slug, value]) => `  ${JSON.stringify(slug)}: ${JSON.stringify(value)},`),
  '};',
  '',
];
writeFileSync('server/dossier-files.mjs', lines.join('\n'));
const sizes = Object.values(out).map((value) => value.length);
console.log(`${Object.keys(out).length} files packed into server/dossier-files.mjs. Largest ${Math.max(...sizes)} characters, ${sizes.reduce((a, b) => a + b, 0)} in total.`);
