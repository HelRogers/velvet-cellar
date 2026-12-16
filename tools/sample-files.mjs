// Made-up private files, for tests and for the private review copy.
//
// Nothing here comes from the game. Every line is plainly marked as a sample,
// so a screenshot or a test log can never show a guest's real file.
// Usage (writes one record per guest in the register, in the same shape as the real file):
//   node tools/sample-files.mjs scratch/sample-private.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROUNDS = ['Meet the room', 'The investigation', 'Compare stories', 'Last enquiries', 'The verdict', 'The reveal'];

/** A made-up record for one guest. `others` are other guests in the register, for the sample relationships. */
export function sampleRecord(guest, others) {
  const tag = `Sample ${guest.slug}`;
  return {
    ...guest,
    // A fuller occupation is made up only where the public one is withheld, so that path is exercised too.
    occupation: guest.publicRole || `${tag} fuller occupation`,
    // About as long as the longest real backstory, so the layout is judged at full length.
    privateBackstory: `${tag} backstory, first paragraph. ${'This is sample text only and stands in for the real file. '.repeat(11)}It ends here.\n\n${tag} backstory, second paragraph. ${'Nothing in this sample comes from the game. '.repeat(9)}It ends here.`,
    objectives: [`${tag} first sample objective, written out at the full length a real one can reach, for the layout.`, `${tag} second sample objective.`, `${tag} third sample objective, a little longer than the second.`, `${tag} fourth sample objective.`],
    relationships: others.map((other, i) => ({ character: other.character, guest: other.guest, text: `${tag} sample link number ${i + 1} to another guest, at a realistic length for the layout.` })),
    roundPreview: ROUNDS.map((title, i) => ({ round: i + 1, title, text: `${tag} sample preview for round ${i + 1}. Sample text only, at about the real length.` })),
  };
}

export function sampleFile(register) {
  const guests = register.guests;
  return { registerSize: guests.length, guests: guests.map((guest, i) => sampleRecord(guest, [1, 2, 3, 4].map((step) => guests[(i + step * 5) % guests.length]))) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] || 'scratch/sample-private.json';
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(sampleFile(JSON.parse(readFileSync('src/content/guests.json', 'utf8'))), null, 1));
  console.log(`Sample private files written to ${out}`);
}
