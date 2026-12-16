// Prepares the private files for the live site: one line of text per guest, to be stored as a
// Netlify environment variable (VC_FILE_<SLUG>). Run only once the hosts have approved it.
//
//   VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/pack-private.mjs /path/outside/the/repo/netlify-env.json
//
// Both paths must be outside the checkout, and the output must never be committed, pasted into a
// chat or logged. This script prints names and sizes only, never a file's contents.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { envKey, isComplete, pack, project, unpack } from '../server/dossier-core.mjs';

const here = resolve('.') + '/';
const source = process.env.VELVET_PRIVATE_FILE && resolve(process.env.VELVET_PRIVATE_FILE);
const target = process.argv[2] && resolve(process.argv[2]);
if (!source || !existsSync(source) || !target) {
  console.log('Usage: VELVET_PRIVATE_FILE=<private records> node tools/pack-private.mjs <output file>');
  process.exit(1);
}
if (source.startsWith(here) || target.startsWith(here)) {
  console.log('Refused: both files must be kept outside the repository.');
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
  out[envKey(guest.slug)] = value;
}
writeFileSync(target, JSON.stringify(out, null, 1), { mode: 0o600 });
const sizes = Object.values(out).map((value) => value.length);
console.log(`${Object.keys(out).length} files packed. Largest ${Math.max(...sizes)} characters, ${sizes.reduce((a, b) => a + b, 0)} in total.`);
