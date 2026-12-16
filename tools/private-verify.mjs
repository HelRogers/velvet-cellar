// Local-only check of the real private files against what the site shows.
//
// Needs the private records, which are kept outside this repository:
//   VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/private-verify.mjs
//
// It builds the site with those files supplied, confirms that nothing from them is in the built
// site, then opens all 24 dossiers and compares every part of each open file with its source.
// It prints counts and, at most, guests' first names. It never prints private text.
import puppeteer from 'puppeteer-core';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startServer } from './serve.mjs';
import { project } from '../server/dossier-core.mjs';

const source = process.env.VELVET_PRIVATE_FILE && resolve(process.env.VELVET_PRIVATE_FILE);
if (!source || !existsSync(source)) {
  console.log('Skipped: VELVET_PRIVATE_FILE is not set, so there are no real files to check.');
  process.exit(0);
}
if (source.startsWith(resolve('.') + '/')) {
  console.log('Refused: the private file is inside the checkout. Keep it outside the repository.');
  process.exit(1);
}
const PRIVATE = JSON.parse(readFileSync(source, 'utf8'));
const REGISTER = JSON.parse(readFileSync('src/content/guests.json', 'utf8'));
const WORDING = JSON.parse(readFileSync('src/content/wording.json', 'utf8'));
const out = 'scratch/builds/real';
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VELVET_|VC_FILE_|NETLIFY$)/.test(key))), VELVET_PRIVATE_FILE: source, VELVET_LAUNCHED: '1' };
const build = spawnSync('npx', ['astro', 'build', '--outDir', out], { env, encoding: 'utf8' });
if (build.status !== 0) { console.log('The build failed.'); process.exit(1); }

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};
const tight = (text) => text.replace(/\s+/g, '');
const names = (list) => list.map((g) => g.guest).join(', ');

// ---------- The source file against the public register ----------
const active = new Map(REGISTER.guests.map((g) => [g.slug, g]));
check('the private file holds exactly the 24 registered players, in the same order', PRIVATE.guests.length === 24 && PRIVATE.guests.map((g) => g.slug).join() === REGISTER.guests.map((g) => g.slug).join());
const mismatched = PRIVATE.guests.filter((g) => { const pub = active.get(g.slug); return !pub || ['guest', 'character', 'publicRole', 'publicStory', 'portrait', 'booklet'].some((key) => pub[key] !== g[key]); });
check('every public field in the private file matches the register, matched by address', mismatched.length === 0, names(mismatched));
const incomplete = PRIVATE.guests.filter((g) => !(g.privateBackstory && g.objectives?.length >= 1 && g.relationships?.length >= 1 && g.roundPreview?.length === 6 && g.roundPreview.every((r, i) => r.round === i + 1 && r.title && r.text)));
check('every file has a backstory, objectives, relationships and six numbered previews', incomplete.length === 0, names(incomplete));
const strangers = PRIVATE.guests.filter((g) => g.relationships.some((r) => { const other = REGISTER.guests.find((x) => x.guest === r.guest); return !other || other.character !== r.character || other.slug === g.slug; }));
check('every relationship names an active player by their real name and their character', strangers.length === 0, names(strangers));

// ---------- The packed set the live site serves ----------
const { default: committed } = await import('../server/dossier-files.mjs');
const { unpack } = await import('../server/dossier-core.mjs');
const stale = PRIVATE.guests.filter((g) => !committed[g.slug] || JSON.stringify(unpack(committed[g.slug])) !== JSON.stringify(project(g)));
check('the packed set served by the live site matches the source for all 24, and holds nobody else', stale.length === 0 && Object.keys(committed).length === 24, names(stale));

// ---------- Nothing private is in the built site ----------
const files = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]));
const shipped = files(out);
const text = shipped.filter((file) => /\.(html|js|css|json|txt|ics|xml|map)$/.test(file) || file.endsWith('_headers')).map((file) => readFileSync(file, 'utf8')).join('\n');
const runs = (words, n = 5) => (words.length <= n ? [words.join(' ')] : [0, Math.floor(words.length / 2) - 2, words.length - n].map((i) => words.slice(i, i + n).join(' ')));
const privateStrings = (g) => [g.privateBackstory, ...g.objectives, ...g.relationships.map((r) => r.text), ...g.roundPreview.map((r) => r.text)];
const leaking = PRIVATE.guests.filter((g) => privateStrings(g).some((s) => runs(s.split(/\s+/)).some((run) => text.includes(run))));
check('no private backstory, objective, relationship or round preview is anywhere in the built site', leaking.length === 0, names(leaking));
const fuller = PRIVATE.guests.filter((g) => g.occupation !== g.publicRole);
// The words a fuller occupation adds to the public one (ignoring little words).
const LITTLE = ['with', 'from', 'into', 'that', 'this', 'turned'];
const extra = (g) => g.occupation.split(/[^A-Za-z’']+/).filter((word) => word.length > 3 && !LITTLE.includes(word.toLowerCase()) && !g.publicRole.toLowerCase().includes(word.toLowerCase()));
check('no fuller occupation is anywhere in the built site', fuller.every((g) => !text.includes(g.occupation)), `${fuller.length} files have one`);
check('no script, map or data file in the build carries the private records', !shipped.some((file) => /guests.*\.json$|private/i.test(file)) && !/privateBackstory|roundPreview|objectives"/.test(text));

// ---------- All 24 dossiers, opened and compared ----------
const server = await startServer(out, { privateFile: source });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
const context = await browser.createBrowserContext();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('script error'));
await page.setViewport({ width: 360, height: 740, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.evaluateOnNewDocument(() => localStorage.setItem('velvet-cellar:invitation-opened', '1'));
await page.goto(server.base, { waitUntil: 'networkidle0' });

const wrong = { public: [], closed: [], role: [], backstory: [], wants: [], knows: [], rounds: [], whole: [], others: [], layout: [], request: [] };
for (const g of PRIVATE.guests) {
  const id = `#dossier-${g.slug}`;
  const file = project(g);
  await page.evaluate((hash) => (location.hash = hash), id);
  await page.waitForFunction((s) => !document.querySelector(s).hidden && document.querySelectorAll(`${s} .rw`).length > 0, { timeout: 5000 }, id).catch(() => {});
  const before = await page.evaluate((s) => {
    const el = document.querySelector(s);
    const fact = (label) => [...el.querySelectorAll('.dossier-facts div')].find((d) => d.querySelector('dt').textContent.trim() === label)?.querySelector('dd').textContent.trim();
    const body = el.querySelector('[data-private-body]').cloneNode(true);
    body.querySelectorAll('.private-heading').forEach((h) => h.remove());
    return { title: el.querySelector('h2 .sr-only').textContent.trim(), guest: fact('Guest'), role: fact('Occupation'), story: el.querySelector('.public-story').textContent.replace(/\s+/g, ' ').trim(), body: body.textContent.trim(), all: el.textContent, alt: el.querySelector('.dossier-portrait img').alt };
  }, id);
  if (!(before.title === g.character && before.guest === g.guest && before.role === (g.publicRole || 'Withheld') && before.story === `“${g.publicStory}”` && before.alt === `Portrait of ${g.character}`)) wrong.public.push(g);
  if (before.body !== '' || (g.occupation !== g.publicRole && (before.all.includes(g.occupation) || extra(g).some((word) => before.alt.includes(word))))) wrong.closed.push(g);
  const asked = server.dossierRequests.length;
  await page.evaluate((s) => { document.querySelector(`${s} [data-private-confirm]`).click(); document.querySelector(`${s} [data-private-gate]`).requestSubmit(); }, id);
  await page.waitForFunction((s) => document.querySelector(`${s} [data-private]`).dataset.state === 'revealed', { timeout: 5000 }, id).catch(() => {});
  const open = await page.evaluate((s) => {
    const el = document.querySelector(s);
    const body = el.querySelector('[data-private-body]');
    const groups = [...body.querySelectorAll('.private-group')];
    const group = (heading) => groups.find((gr) => gr.querySelector('.private-heading')?.textContent.trim() === heading);
    const lines = (gr, sel) => (gr ? [...gr.querySelectorAll(sel)].map((n) => n.textContent.replace(/\s+/g, ' ').trim()) : []);
    const labels = JSON.parse(el.querySelector('[data-private]').dataset.labels);
    const sheet = el.querySelector('[data-private]').getBoundingClientRect();
    return {
      role: body.querySelector('.private-role-line')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      backstory: lines(group(labels[0]), 'p'),
      wants: lines(group(labels[1]), 'li'),
      knows: [...(group(labels[2])?.querySelectorAll('li') ?? [])].map((li) => ({ lead: li.querySelector('.private-lead').textContent.trim(), text: li.querySelector('.private-text').textContent.replace(/\s+/g, ' ').trim() })),
      rounds: [...(group(labels[3])?.querySelectorAll('li') ?? [])].map((li) => ({ lead: li.querySelector('.private-lead').textContent.trim(), text: li.querySelector('.private-text').textContent.replace(/\s+/g, ' ').trim() })),
      whole: body.textContent,
      others: [...document.querySelectorAll('[data-private-body]')].filter((b) => !b.closest(s) && b.textContent.trim()).length,
      fits: el.scrollWidth <= el.clientWidth + 1 && [...body.querySelectorAll('p, li, h4')].every((n) => { const r = n.getBoundingClientRect(); return r.left >= sheet.left - 1 && r.right <= sheet.right + 1; }),
      links: body.querySelectorAll('a').length,
    };
  }, id);
  const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i].replace(/\s+/g, ' ').trim());
  if (open.role !== (file.role ? `Role on file ${file.role}` : '')) wrong.role.push(g);
  if (!same(open.backstory, file.backstory)) wrong.backstory.push(g);
  if (!same(open.wants, file.wants)) wrong.wants.push(g);
  if (!(open.knows.length === file.knows.length && open.knows.every((k, i) => k.lead === `${file.knows[i].character} (${file.knows[i].guest})` && k.text === file.knows[i].text.replace(/\s+/g, ' ').trim()))) wrong.knows.push(g);
  if (!(open.rounds.length === 6 && open.rounds.every((r, i) => r.lead === `Round ${i + 1}. ${file.rounds[i].title}` && r.text === file.rounds[i].text.replace(/\s+/g, ' ').trim()))) wrong.rounds.push(g);
  const expected = tight([file.role ? `Role on file ${file.role}` : '', WORDING.privateLabels[0], ...file.backstory, WORDING.privateLabels[1], ...file.wants, WORDING.privateLabels[2], ...file.knows.map((k) => `${k.character} (${k.guest}) ${k.text}`), WORDING.privateLabels[3], ...file.rounds.map((r) => `Round ${r.round}. ${r.title} ${r.text}`)].join(' '));
  if (tight(open.whole) !== expected) wrong.whole.push(g);
  if (open.others !== 0 || open.links !== 0) wrong.others.push(g);
  if (!open.fits) wrong.layout.push(g);
  const made = server.dossierRequests.slice(asked);
  if (!(made.length === 1 && made[0].path === `/confidential/${g.slug}` && made[0].status === 200)) wrong.request.push(g);
}
check('24 of 24: public sheet matches the register (name, guest, public role, Public Story, portrait)', wrong.public.length === 0, names(wrong.public));
check('24 of 24: before confirmation nothing private is shown, including any fuller occupation', wrong.closed.length === 0, names(wrong.closed));
check(`fuller occupation shown, after confirmation only, on the ${fuller.length} files that have one and no others`, wrong.role.length === 0, names(wrong.role));
check('24 of 24: private backstory matches its source, paragraph for paragraph', wrong.backstory.length === 0, names(wrong.backstory));
check('24 of 24: objectives match their source, item for item', wrong.wants.length === 0, names(wrong.wants));
check('24 of 24: relationships match their source, with the right real name in brackets', wrong.knows.length === 0, names(wrong.knows));
check('24 of 24: six round previews match their source, numbered one to six', wrong.rounds.length === 0, names(wrong.rounds));
check('24 of 24: the open file holds exactly its source and nothing more', wrong.whole.length === 0, names(wrong.whole));
check('24 of 24: no other dossier is opened, and no name links into another guest’s file', wrong.others.length === 0, names(wrong.others));
check('24 of 24: one request each, for that guest’s own file', wrong.request.length === 0, names(wrong.request));
check('24 of 24: the real text fits a 360px phone with no sideways scroll', wrong.layout.length === 0, names(wrong.layout));

// ---------- Withheld roles cannot be found by searching ----------
await page.evaluate(() => (location.hash = '#archives'));
const searchable = await page.evaluate(() => [...document.querySelectorAll('[data-archive-item]')].map((el) => el.dataset.search).join(' | '));
// Portraits are described by character name only. (Mood board and invitation descriptions are the hosts' own public wording.)
const alts = await page.evaluate(() => [...document.querySelectorAll('.dossier-portrait img')].map((img) => img.alt).join(' | ').toLowerCase());
const findable = [];
for (const g of fuller) {
  for (const word of extra(g)) {
    const found = await page.evaluate((q) => { const input = document.querySelector('[data-archive-search]'); input.value = q; input.dispatchEvent(new Event('input')); return [...document.querySelectorAll('[data-archive-item]')].filter((el) => !el.hidden).length; }, word);
    if (found > 0 || searchable.includes(word.toLowerCase()) || alts.includes(word.toLowerCase())) findable.push(g);
  }
}
check('no withheld or fuller occupation can be found by searching, or appears in any portrait description', findable.length === 0, names([...new Set(findable)]));
check('no script errors', errors.length === 0);

await browser.close();
server.close();
console.log(`\nReal files: ${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
