// Tests for the code that hands out a guest's private file (server/dossier-core.mjs),
// which is the same code the live site's function runs. Sample data only.
import { readFileSync } from 'node:fs';
import { envKey, envProvider, isComplete, pack, packedProvider, project, respond, suppliesAll, unpack } from '../server/dossier-core.mjs';
import committed from '../server/dossier-files.mjs';
import { sampleFile } from './sample-files.mjs';

const REGISTER = JSON.parse(readFileSync('src/content/guests.json', 'utf8'));
const SAMPLE = sampleFile(REGISTER);
let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  if (!ok || process.argv.includes('--verbose')) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

// The live arrangement: one environment variable per guest.
const env = Object.fromEntries(SAMPLE.guests.map((g) => [envKey(g.slug), pack(project(g))]));
const provider = envProvider((key) => env[key]);
const ask = (path, { method = 'POST', body = { confirmed: true } } = {}) =>
  respond(new Request(`https://example.org${path}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined }), provider);

const first = SAMPLE.guests[0];
const withheld = SAMPLE.guests.find((g) => g.publicRole === '');
const projected = project(first);
check('a file is reduced to exactly what the dossier shows', Object.keys(projected).join() === 'role,backstory,wants,knows,rounds' && projected.backstory.length === 2 && projected.rounds.length === 6 && !JSON.stringify(projected).includes(first.publicStory));
check('the fuller occupation is included only where it differs from the public one', projected.role === '' && project(withheld).role === withheld.occupation);
check('a packed file survives the round trip unchanged', JSON.stringify(unpack(pack(projected))) === JSON.stringify(projected));
const sizes = Object.values(env).map((value) => value.length);
check('every packed file is comfortably within the size of one environment variable', Math.max(...sizes) < 4000, `largest ${Math.max(...sizes)} characters`);
check('variable names are derived from the dossier address', envKey('kitty-adams') === 'VC_FILE_KITTY_ADAMS' && envKey('vivi-st-james') === 'VC_FILE_VIVI_ST_JAMES');
check('all 24 files are recognised as supplied; one missing or incomplete file is not', suppliesAll(provider, REGISTER.guests.map((g) => g.slug)) && !suppliesAll(envProvider((key) => (key === envKey(first.slug) ? undefined : env[key])), REGISTER.guests.map((g) => g.slug)) && !isComplete({ ...projected, rounds: projected.rounds.slice(0, 5) }) && !suppliesAll(envProvider(() => 'not a packed file'), [first.slug]));

// The arrangement in use: a packed set keyed by dossier address (server/dossier-files.mjs).
const set = Object.fromEntries(SAMPLE.guests.map((g) => [g.slug, pack(project(g))]));
const fromSet = packedProvider(set);
check('a packed set hands out each guest’s own file and nothing for an unknown or inherited name', JSON.stringify(fromSet(first.slug)) === JSON.stringify(projected) && fromSet('nobody-here') === null && fromSet('constructor') === null && fromSet('__proto__') === null && packedProvider(undefined)(first.slug) === null);
check('the committed set holds a complete file for each of the 24 registered players and for nobody else (contents not inspected)', suppliesAll(packedProvider(committed), REGISTER.guests.map((g) => g.slug)) && Object.keys(committed).join() === REGISTER.guests.map((g) => g.slug).join());

const ok = await ask(`/confidential/${first.slug}`);
const sent = await ok.json();
check('a confirmed request for one guest returns that guest’s file and nothing else', ok.status === 200 && sent.slug === first.slug && JSON.stringify(sent.file) === JSON.stringify(projected) && Object.keys(sent).join() === 'slug,file');
check('the answer may not be stored or indexed', /no-store/.test(ok.headers.get('cache-control')) && /private/.test(ok.headers.get('cache-control')) && /noindex/.test(ok.headers.get('x-robots-tag')) && ok.headers.get('referrer-policy') === 'no-referrer');
check('a request without the confirmation is refused', (await ask(`/confidential/${first.slug}`, { body: {} })).status === 400 && (await ask(`/confidential/${first.slug}`, { body: { confirmed: 'yes' } })).status === 400);
check('only POST is answered', (await ask(`/confidential/${first.slug}`, { method: 'GET' })).status === 405);
for (const path of ['/confidential/', '/confidential/nobody-here', '/confidential/maggie-sinclair', '/confidential/..%2F..%2Fetc', '/confidential/KITTY-ADAMS', `/confidential/${first.slug}/extra`, '/confidential/*', '/elsewhere/kitty-adams']) {
  const response = await ask(path);
  const body = await response.text();
  check(`refused, giving nothing away: ${path}`, response.status === 404 && !body.includes('Sample') && /no-store/.test(response.headers.get('cache-control')));
}
const everything = await ask('/confidential/');
check('there is no way to ask for every file at once', everything.status === 404);
const broken = await respond(new Request(`https://example.org/confidential/${first.slug}`, { method: 'POST', body: JSON.stringify({ confirmed: true }) }), () => { throw new Error('store unavailable'); });
check('if the files cannot be read the request fails closed', broken.status === 503 && !(await broken.text()).includes('Sample'));
const empty = await respond(new Request(`https://example.org/confidential/${first.slug}`, { method: 'POST', body: JSON.stringify({ confirmed: true }) }), envProvider(() => undefined));
check('with no files supplied, every request is answered “not on file”', empty.status === 404);

console.log(`\nPrivate-file handler: ${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
