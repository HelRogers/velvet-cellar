// Builds every state of the site and runs every suite. Usage: npm run check
//
// The site can be in several states (dossiers launched or not, RSVP open or closed, voting sealed
// or open). Each is built into its own folder under scratch/builds, using the local-only overrides
// described in src/lib/state.ts, so the real settings in src/content/site.json are never touched.
// The browser tests are served made-up sample files (tools/sample-files.mjs), never the real ones.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sampleFile } from './sample-files.mjs';

mkdirSync('scratch/builds', { recursive: true });
const SAMPLE = resolve('scratch/sample-private.json');
writeFileSync(SAMPLE, JSON.stringify(sampleFile(JSON.parse(readFileSync('src/content/guests.json', 'utf8')))));

// Start from a clean slate: none of the overrides may leak in from the shell.
const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VELVET_|VC_FILE_|NETLIFY$)/.test(key)));
export const DUMMY_FORM = 'https://example.org/dummy-voting-form';
const builds = {
  live: {}, // exactly as committed: what guests see
  'rsvp-open': { VELVET_RSVP: 'open' }, // the same, with the RSVP book reopened: the reservation slip must keep working
  'launched-without-files': { VELVET_NO_FILES: '1' }, // as if no private files had been supplied: must fail closed
  staged: { VELVET_LAUNCHED: '0' }, // files supplied but the dossiers switched off: must fail closed
  'voting-open': { VELVET_VOTING_URL: DUMMY_FORM },
};

const run = (label, command, args, env = base) => {
  console.log(`\n— ${label}`);
  const result = spawnSync(command, args, { stdio: ['ignore', 'pipe', 'inherit'], env, encoding: 'utf8' });
  const lines = result.stdout.trim().split('\n');
  console.log(command === 'npx' ? lines.filter((line) => /error|warn|Complete!/i.test(line)).join('\n') : result.stdout.trim());
  if (result.status !== 0) {
    if (command === 'npx') console.log(lines.slice(-30).join('\n'));
    console.log(`\nFAILED: ${label}`);
    process.exit(1);
  }
};

for (const [name, env] of Object.entries(builds)) run(`build: ${name}`, 'npx', ['astro', 'build', '--outDir', `scratch/builds/${name}`], { ...base, ...env });
run('private-file handler', 'node', ['tools/core.test.mjs']);
run('invitation', 'node', ['tools/interactions.mjs', 'scratch/builds/live']);
run('site (with the RSVP book open, so the slip is tested too)', 'node', ['tools/site.test.mjs', 'scratch/builds/rsvp-open']);
run('the live settings and the other states', 'node', ['tools/states.test.mjs', 'scratch/builds']);
console.log('\nAll suites passed.');
