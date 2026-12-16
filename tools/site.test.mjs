// Tests for everything beyond the invitation: sections, navigation, countdown,
// RSVP, archive, dossier, mood boards, questions and layout.
// Usage: npm run build && node tools/site.test.mjs [dir]
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { sampleFile } from './sample-files.mjs';
import { project } from '../server/dossier-core.mjs';

const dir = process.argv[2] || 'dist';
let postStatus = 404; // what "Netlify" answers to a form post; tests change it

// The private half of every dossier used here is made-up sample text. No guest's real file is
// read by this suite, printed in its output or kept in this repository.
const REGISTER = JSON.parse(readFileSync('src/content/guests.json', 'utf8'));
const GUESTS = REGISTER.guests;
const SAMPLE = sampleFile(REGISTER);
mkdirSync('scratch', { recursive: true });
const SAMPLE_PATH = 'scratch/sample-private.json';
writeFileSync(SAMPLE_PATH, JSON.stringify(SAMPLE));
const server = await startServer(dir, { onPost: () => postStatus, privateFile: SAMPLE_PATH });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ADDRESS = '49 Trelawney Road, Redland, Bristol';

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  if (!ok || process.argv.includes('--verbose')) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

const SITE = JSON.parse(readFileSync('src/content/site.json', 'utf8'));
const WORDING = JSON.parse(readFileSync('src/content/wording.json', 'utf8'));
const HTML = readFileSync(join(dir, 'index.html'), 'utf8');
const RETIRED = REGISTER.retired;
const squash = (text) => text.replace(/\s+/g, ' ').trim();
/** Everything the open private file should read, in order, for one guest's (sample) record. */
const tight = (text) => text.replace(/\s+/g, '');
const expectedFile = (slug) => {
  const file = project(SAMPLE.guests.find((g) => g.slug === slug));
  return tight([
    file.role ? `Role on file ${file.role}` : '',
    WORDING.privateLabels[0], ...file.backstory,
    WORDING.privateLabels[1], ...file.wants,
    WORDING.privateLabels[2], ...file.knows.map((k) => `${k.character} (${k.guest}) ${k.text}`),
    WORDING.privateLabels[3], ...file.rounds.map((r) => `Round ${r.round}. ${r.title} ${r.text}`),
  ].join(' '));
};
const builtFiles = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? builtFiles(join(folder, entry.name)) : [join(folder, entry.name)]));

// ---------- The register, and what the built site gives away ----------
{
  const by = (guest) => GUESTS.find((g) => g.guest === guest);
  check('24 players, each with every public field filled and a booklet handed out on the night', GUESTS.length === 24 && REGISTER.registerSize === 24 && GUESTS.every((g) => g.slug && g.guest && g.character && typeof g.publicRole === 'string' && g.publicStory && g.portrait && g.booklet === 'on-the-night'));
  check('guest names and dossier addresses are unique', new Set(GUESTS.map((g) => g.guest)).size === 24 && new Set(GUESTS.map((g) => g.slug)).size === 24);
  check('the repository’s register holds public information only', GUESTS.every((g) => Object.keys(g).every((key) => ['slug', 'guest', 'character', 'publicRole', 'publicStory', 'portrait', 'booklet', 'aliases'].includes(key))));
  check('names exactly as the hosts have them: Cleo “Kitty” Adams, Dr Wilfred “Willy” Hughes, Freddy “Flash” Brooks; Jenny and Oliver keep their names', by('Carys').character === 'Cleo “Kitty” Adams' && by('Josh').character === 'Dr Wilfred “Willy” Hughes' && by('Max').character === 'Freddy “Flash” Brooks' && Boolean(by('Jenny')) && Boolean(by('Oliver')));
  check('Liv Evans has one record, as Rosie “Red” O’Hara', GUESTS.filter((g) => /Liv|Olivia/.test(g.guest)).length === 1 && by('Liv Evans').slug === 'red-ohara' && by('Liv Evans').character === 'Rosie “Red” O’Hara');
  check('two public roles are withheld and shown as such', GUESTS.filter((g) => g.publicRole === '').map((g) => g.guest).join() === 'Hugo,Oliver');
  const shipped = builtFiles(dir);
  const text = shipped.filter((file) => /\.(html|js|css|json|txt|ics)$/.test(file) || file.endsWith('_headers')).map((file) => readFileSync(file, 'utf8')).join('\n');
  check('the three retired files are gone from the built site: no register entry, dossier, portrait or mention', RETIRED.length === 3 && RETIRED.every((slug) => !text.includes(slug) && !shipped.some((file) => file.includes(slug))) && !/Olivia S|Catherine|Emily/.test(HTML));
  check('no private file is built into the site: not in the page, a script or any other file', !/Sample [a-z-]+ (backstory|first|second|third|fourth|sample|fuller)/.test(text) && !text.includes('fuller occupation') && !/data-sealed=|privateBackstory|roundPreview|VC_FILE_/.test(text));
  const PACKED = Object.values((await import('../server/dossier-files.mjs')).default);
  check('the packed private files are not in the website’s own files either: they are only ever sent one at a time, on confirmation', PACKED.length === 24 && !PACKED.some((value) => text.includes(value.slice(0, 48)) || text.includes(value.slice(200, 248))) && !shipped.some((file) => /dossier-files|dossier-core/.test(file)));
  check('the build holds no booklet, evidence or other document', !shipped.some((file) => /\.(pdf|docx?|zip)$/i.test(file)));
  check('the supplied screenshots are not part of the site', !/IMG_90|c81b0697|4f8fd6ce|e7c2869c/.test(HTML));
}

/** A fresh visitor who has already opened the invitation. */
async function visitor({ width = 390, height = 760, hash = '', before } = {}) {
  const context = await browser.createBrowserContext();
  await context.overridePermissions(server.base, ['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('request', (r) => !r.url().startsWith(server.base) && !r.url().startsWith('data:') && outside.push(r.url()));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => {
    try {
      localStorage.setItem('velvet-cellar:invitation-opened', '1');
    } catch {}
  });
  if (before) await page.evaluateOnNewDocument(before);
  await page.goto(server.base + hash, { waitUntil: 'networkidle0' });
  return { context, page, errors, outside };
}
/** Wait for a smooth scroll to finish: true once the section's top is near the top of the screen. */
const arrivesAt = (page, selector) =>
  page
    .waitForFunction((s) => Math.abs(document.querySelector(s).getBoundingClientRect().top) < 140, { timeout: 6000 }, selector)
    .then(() => true, () => false);
const text = (page, selector) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? '', selector);
const visible = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  }, selector);

// ---------- Structure ----------
{
  const { context, page, errors, outside } = await visitor();
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('main [id]')].map((el) => el.id).filter((id) => ['invitation', 'welcome', 'particulars', 'countdown', 'intrigue', 'archives', 'dress', 'radio', 'noticeboard', 'faqs', 'verdict', 'remember'].includes(id))
  );
  check('all sections present, in the approved order', order.join(' ') === 'invitation welcome particulars countdown intrigue archives dress radio noticeboard faqs verdict remember', order.join(' '));
  check('one main heading, sections headed in order', await page.evaluate(() => document.querySelectorAll('h1').length === 1 && document.querySelectorAll('main h2').length >= 11));
  check('footer carries the closing lines', /Est\. 1925/.test(await text(page, '.site-footer')) && /Strictly for invited guests/.test(await text(page, '.site-footer')));
  check('the build carries Netlify\'s no-index header rules', /X-Robots-Tag: noindex/.test(readFileSync(join(dir, '_headers'), 'utf8')));
  check('the parked entrance page is not in the build', !existsSync(join(dir, 'door')));
  check('search engines are told not to index the page', await page.evaluate(() => /noindex/.test(document.querySelector('meta[name=robots]').content)));
  check('page title and description reveal nothing private', await page.evaluate(() => !/Carys|Thomas|Trelawney|birthday/i.test(document.title + document.querySelector('meta[name=description]').content)));
  check('nothing is loaded from other websites (no trackers, no font services)', outside.length === 0, outside.join(', '));
  check('no script errors on load', errors.length === 0, errors.join(' | '));

  // ---------- Navigation (phone) ----------
  check('navigation stays out of the way on the invitation', !(await visible(page, '.site-nav')));
  await page.evaluate(() => document.querySelector('#particulars').scrollIntoView({ behavior: 'instant' }));
  await sleep(500);
  check('navigation appears once past the invitation', await visible(page, '.site-nav'));
  await page.click('[data-nav-open]');
  await sleep(300);
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-nav-menu] a')].map((a) => a.textContent.trim()));
  check('menu lists the approved items, with The Verdict always in reach', labels.join('|') === 'Invitation|The Evening|Your Character|Dress Code|The Radio|Noticeboard|FAQs|The Verdict', labels.join('|'));
  check('the gallery is absent from the menu until switched on', !labels.some((l) => /Gallery/.test(l)));
  check('every menu link points at a section that exists', await page.evaluate(() => [...document.querySelectorAll('[data-nav-menu] a')].every((a) => document.querySelector(a.getAttribute('href')))));
  await page.click('[data-nav-menu] a[href="#faqs"]');
  const arrived = await arrivesAt(page, '#faqs');
  await sleep(300);
  check('choosing a menu item closes the menu and goes to the section', arrived && (await page.evaluate(() => !document.querySelector('[data-nav-menu]').open && location.hash === '#faqs')));
  check('section headings are not hidden under the navigation bar', await page.evaluate(() => document.querySelector('#faqs h2').getBoundingClientRect().top >= document.querySelector('.site-nav').getBoundingClientRect().bottom - 1));

  // ---------- Countdown ----------
  const clock = await page.evaluate(() => {
    const target = Date.parse(document.querySelector('[data-countdown]').dataset.target);
    const shown = Object.fromEntries([...document.querySelectorAll('[data-unit]')].map((el) => [el.dataset.unit, Number(el.textContent)]));
    const shownSeconds = shown.days * 86400 + shown.hours * 3600 + shown.minutes * 60 + shown.seconds;
    return { target: new Date(target).toISOString(), drift: Math.abs(shownSeconds - Math.floor((target - Date.now()) / 1000)) };
  });
  check('countdown targets 7 pm London time on 18 December 2026', clock.target === '2026-12-18T19:00:00.000Z', clock.target);
  check('countdown shows the true time remaining', clock.drift <= 2, `${clock.drift}s out`);
  const before = await text(page, '[data-unit="seconds"]');
  await sleep(1200);
  check('countdown ticks', before !== (await text(page, '[data-unit="seconds"]')));

  // ---------- The Evening's Particulars ----------
  const particulars = await text(page, '.particulars');
  check('particulars are real text with every confirmed detail', ['Friday 18th December 2026', '7 o’clock in the evening', ADDRESS, 'Roaring Twenties eveningwear', '28th November 2026'].every((s) => particulars.includes(s)));
  const notes = await text(page, '[data-particulars-notes]');
  check('the hosts’ practical note sits with the particulars: doors at 7 pm, the mystery at 8 pm', notes.includes(WORDING.practical) && /from 7 pm on Friday 18 December/.test(notes) && /starts at 8 pm/.test(notes));
  check('the correction to the printed invitation is shown with the particulars, as real text', notes.includes(WORDING.invitationUpdate));
  const correction = await page.evaluate(() => { const note = document.querySelector('#invitation-update'); const back = document.querySelector('[data-face-back] img'); return { text: note?.textContent.replace(/\s+/g, ' ').trim() ?? '', described: back.getAttribute('aria-describedby'), alt: back.alt }; });
  check('the same correction sits beside the invitation and is read out with the card; the artwork’s description stays faithful', correction.text.includes(WORDING.invitationUpdate) && correction.described === 'invitation-update' && correction.alt === SITE.invitation.backAlt);
  check('the RSVP button sits directly beneath the particulars', await page.evaluate(() => {
    const doc = document.querySelector('.particulars-card .document').getBoundingClientRect();
    const btn = document.querySelector('.reserve').getBoundingClientRect();
    return btn.top >= doc.bottom - 40 && btn.top <= doc.bottom + 10;
  }));
  const prominence = await page.evaluate(() => {
    const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const reserve = document.querySelector('.reserve');
    const others = [...document.querySelectorAll('main .beyond .btn')].filter((el) => el.getBoundingClientRect().width > 0);
    const r = reserve.getBoundingClientRect();
    return { width: Math.round(r.width), height: Math.round(r.height), largest: others.every((el) => area(el) < area(reserve) * 0.75), text: reserve.textContent.replace(/\s+/g, ' ').trim() };
  });
  check('the RSVP button is the largest control on the page and states the reply date', prominence.height >= 80 && prominence.width >= 300 && prominence.largest && /Reserve your place/.test(prominence.text) && /28th November 2026/.test(prominence.text), JSON.stringify(prominence));
  await page.evaluate(() => document.querySelector('[data-copy-address]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('[data-copy-address]');
  await sleep(300);
  check('Copy the address puts the address on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === ADDRESS);
  check('copying is confirmed in words', (await text(page, '[data-copy-status]')).includes(ADDRESS) && /copied/i.test(await text(page, '[data-copy-label]')));
  const ics = readFileSync(join(dir, 'the-velvet-cellar.ics'), 'utf8');
  check('calendar file: correct start, place and no invented end time', /DTSTART:20261218T190000Z/.test(ics) && ics.includes('LOCATION:49 Trelawney Road\\, Redland\\, Bristol') && !/DTEND/.test(ics));
  const google = await page.evaluate(() => [...document.querySelectorAll('.desk-tools a')].find((a) => /google/.test(a.href))?.href ?? '');
  check('Google Calendar link carries the same date and place', /dates=20261218T190000Z/.test(google) && decodeURIComponent(google).includes(ADDRESS));

  // ---------- RSVP ----------
  // The shortcuts: in the bar, and at the top of the menu.
  check('an RSVP shortcut stays in the navigation bar', await visible(page, '.nav-rsvp'));
  await page.click('.nav-rsvp');
  await sleep(300);
  check('the RSVP shortcut in the bar opens the reservation slip', await page.evaluate(() => document.querySelector('[data-rsvp-dialog]').open));
  await page.keyboard.press('Escape');
  await page.click('[data-nav-open]');
  await sleep(300);
  await page.click('.nav-menu-rsvp');
  await sleep(300);
  check('the RSVP button in the menu closes the menu and opens the slip', await page.evaluate(() => document.querySelector('[data-rsvp-dialog]').open && !document.querySelector('[data-nav-menu]').open));
  await page.keyboard.press('Escape');

  await page.evaluate(() => document.querySelector('.reserve').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('.reserve');
  await sleep(350);
  check('RSVP opens as a reservation slip', await page.evaluate(() => document.querySelector('[data-rsvp-dialog]').open));
  check('the slip asks only for name, attendance and an optional message', await page.evaluate(() => [...document.querySelectorAll('[data-rsvp-form] [name]')].map((el) => el.name).filter((n, i, a) => a.indexOf(n) === i).join(',') === 'form-name,bot-field,name,attending,message'));
  await page.click('[data-rsvp-submit]');
  check('empty slip: asks for a name and sends nothing', (await visible(page, '#rsvp-name-error')) && server.posts.length === 0);
  await page.type('#rsvp-name', 'Test Guest');
  await page.click('[data-rsvp-submit]');
  check('no attendance chosen: asks for one and sends nothing', (await visible(page, '#rsvp-attending-error')) && server.posts.length === 0);
  await page.click('input[name=attending][value="Attending"]');
  postStatus = 404;
  await page.click('[data-rsvp-submit]');
  await sleep(500);
  check('if the reservations book does not accept it, the guest is told and no success is shown', (await visible(page, '[data-rsvp-error]')) && !(await visible(page, '[data-rsvp-result]')) && /could not be sent/.test(await text(page, '[data-rsvp-error]')));
  postStatus = 200;
  await page.click('[data-rsvp-submit]');
  await sleep(500);
  const sent = server.posts.at(-1);
  check('accepted: the slip is posted with the form name Netlify expects', Boolean(sent) && sent.path === '/' && /form-name=rsvp/.test(sent.body) && /name=Test\+Guest/.test(sent.body) && /attending=Attending/.test(sent.body));
  check('accepted (attending): the approved confirmation is shown', /Your place at The Velvet Cellar has been reserved/.test(await text(page, '[data-rsvp-result-text]')));
  await page.click('[data-rsvp-result] [data-rsvp-close]');
  await page.click('.reserve');
  await sleep(300);
  await page.type('#rsvp-name', 'Second Guest');
  await page.click('input[name=attending][value="Unable to attend"]');
  await page.click('[data-rsvp-submit]');
  await sleep(500);
  check('accepted (unable to attend): the approved message is shown', /You will be missed at The Velvet Cellar/.test(await text(page, '[data-rsvp-result-text]')));
  await page.keyboard.press('Escape');
  check('other guests’ responses appear nowhere on the page', !(await page.evaluate(() => document.body.innerText.includes('Test Guest'))));

  // ---------- An Evening of Intrigue ----------
  const intrigue = await page.evaluate(() => ({ lede: document.querySelector('#intrigue .section-lede').textContent.replace(/\s+/g, ' ').trim(), steps: [...document.querySelectorAll('.thread-step')].map((li) => ({ title: li.querySelector('h3').textContent.trim(), text: li.querySelector('p').textContent.replace(/\s+/g, ' ').trim(), numeral: li.querySelector('.thread-numeral').textContent.trim() })) }));
  check('An Evening of Intrigue: the hosts’ introduction and six steps, word for word', intrigue.lede === WORDING.intro && intrigue.steps.length === 6 && WORDING.steps.every((step, i) => intrigue.steps[i].title === step.title && intrigue.steps[i].text === step.text && intrigue.steps[i].numeral === step.numeral));
  check('round tables are described as discussions: nobody is eliminated, no vote until the end, no fixed room', /Nobody gets eliminated/.test(intrigue.steps[3].text) && !/eliminat(ed|ion) (each|every)|vote (each|after every) round/i.test(JSON.stringify(intrigue)) && !/living room|kitchen|upstairs/i.test(JSON.stringify(intrigue.steps)));
  const rules = await page.evaluate(() => [...document.querySelectorAll('.rules-list li')].map((li) => li.textContent.trim()));
  const answers = JSON.parse(readFileSync('src/content/faqs.json', 'utf8')).map((f) => f.answer);
  check('house rules: still nine, with the garden rule in place of the window', rules.length === 9 && rules[2] === WORDING.houseRule && /garden through the downstairs kitchen/.test(rules[2]) && !/window/i.test(rules.join(' ')) && /poker/.test(rules.join(' ')) && /balcony/.test(rules.join(' ')) && rules.every((r) => !answers.some((a) => a.includes(r))));

  // ---------- The Confidential Archives ----------
  const counts = await page.evaluate(() => ({ files: document.querySelectorAll('.file').length, real: document.querySelectorAll('[data-archive-item]').length, blanks: document.querySelectorAll('[data-archive-blank]').length }));
  check('register holds all 24 players and no blank files', counts.files === 24 && counts.real === 24 && counts.blanks === 0, JSON.stringify(counts));
  const cards = await page.evaluate(() => [...document.querySelectorAll('[data-archive-item]')].map((el) => ({ guest: el.querySelector('.file-guest').textContent.trim(), character: el.querySelector('.file-character').textContent.trim(), role: el.querySelector('.file-role').textContent.trim(), status: el.querySelector('.file-status').textContent.replace(/\s+/g, ' ').trim(), href: el.querySelector('a').getAttribute('href'), all: el.textContent })));
  check('every card shows the right guest, character and public role, in the hosts’ order', GUESTS.every((g, i) => cards[i]?.guest === g.guest && cards[i].character === g.character && cards[i].role === (g.publicRole || 'Occupation withheld') && cards[i].href === `#dossier-${g.slug}`));
  check('every card carries the new status, and no card promises a booklet online', cards.every((c) => c.status === WORDING.archivesStatus) && !cards.some((c) => /sealed|released|download/i.test(c.all)));
  check('internal file numbers are no longer shown', !cards.some((c) => /VC-1925|File No/i.test(c.all)) && !/VC-1925-\d/.test(HTML));
  check('Jos and Josh are separate entries; Liv Evans appears once; no retired guest is listed', ['Liv Evans', 'Jos', 'Josh'].every((name) => cards.filter((c) => c.guest === name).length === 1) && !cards.some((c) => /^(Catherine|Emily|Olivia)/.test(c.guest)));
  await page.evaluate(() => document.querySelector('[data-archive-search]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  const search = async (query) => {
    await page.$eval('[data-archive-search]', (el, q) => { el.value = q; el.dispatchEvent(new Event('input')); }, query);
    return page.evaluate(() => [...document.querySelectorAll('.file')].filter((el) => !el.hidden).map((el) => el.querySelector('.file-guest').textContent.trim()));
  };
  await page.type('[data-archive-search]', 'kitty');
  check('search finds a guest by character name', await page.evaluate(() => [...document.querySelectorAll('.file')].filter((el) => !el.hidden).length === 1) && (await text(page, '[data-archive-count]')) === '1 file found');
  check('search finds a guest by their own name', (await search('hugo')).join() === 'Hugo');
  check('search understands the other names guests go by: Jen, Olly, Ollie and Olivia E', (await search('Jen')).join() === 'Jenny' && (await search('olly')).join() === 'Oliver' && (await search('Ollie')).join() === 'Oliver' && (await search('Olivia E')).join() === 'Liv Evans' && (await search('olivia')).join() === 'Liv Evans');
  check('search copes with apostrophes and full stops however they are typed', (await search("o'hara")).join() === 'Liv Evans' && (await search('O’Hara')).join() === 'Liv Evans' && (await search('st james')).join() === 'Sophie');
  check('search looks at names only, so no occupation (public or withheld) can be looked up', (await search('flower seller')).length === 0 && (await search('detective')).length === 0 && (await search('withheld')).length === 0 && (await page.evaluate(() => [...document.querySelectorAll('[data-archive-item]')].every((el) => !/withheld|occupation/.test(el.dataset.search)))));
  check('search finds no retired file', (await search('maggie')).length === 0 && (await search('gigi')).length === 0 && (await search('ruby')).length === 0 && (await search('catherine')).length === 0);
  await search('zzz');
  check('search with no match says so', await visible(page, '[data-archive-empty]'));
  await search('');
  check('clearing the search restores all 24', await page.evaluate(() => [...document.querySelectorAll('.file')].filter((el) => !el.hidden).length === 24));

  // ---------- A dossier ----------
  const KITTY = GUESTS.find((g) => g.slug === 'kitty-adams');
  await page.evaluate(() => document.querySelector('a.file-card[href="#dossier-kitty-adams"]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('a.file-card[href="#dossier-kitty-adams"]');
  await sleep(700);
  check('selecting a file opens that dossier at its own address', await page.evaluate(() => location.hash === '#dossier-kitty-adams' && !document.querySelector('#dossier-kitty-adams').hidden));
  const dossier = await text(page, '#dossier-kitty-adams');
  check('dossier shows guest, character and occupation as supplied, with the new status', ['Carys', 'Cleo “Kitty” Adams', 'Private Detective', WORDING.dossierStatus].every((s) => dossier.includes(s)));
  check('the Public Story is shown in full', dossier.includes(KITTY.publicStory));
  check('the foot of the dossier explains the pocket booklet, in the hosts’ words', dossier.includes(WORDING.dossierFooter));
  check('the old sealed-booklet panel and its promises are gone', !/Further Correspondence|certain matters remain confidential|released here|further confidential instructions/i.test(dossier));
  check('no booklet, file, link or download is offered', await page.evaluate(() => !document.querySelector('#dossier-kitty-adams a[href$=".pdf"], #dossier-kitty-adams [download], #dossier-kitty-adams .dossier-booklet a')));
  check('the page behind the dossier cannot be reached while it is open', await page.evaluate(() => document.querySelector('main').inert));
  check('keyboard focus moves into the dossier', await page.evaluate(() => document.querySelector('#dossier-kitty-adams').contains(document.activeElement)));

  // ---------- The redacted private file ----------
  const priv = '#dossier-kitty-adams [data-private]';
  const phrase = 'Sample kitty-adams';
  const state = () => page.evaluate((s) => document.querySelector(s).dataset.state, priv);
  /** What can be read in the private part, leaving out the hosts' four headings (which are public wording). */
  const bodyOf = (sel = priv) => page.evaluate((s) => { const body = document.querySelector(`${s} [data-private-body]`).cloneNode(true); body.querySelectorAll('.private-heading').forEach((h) => h.remove()); return body.textContent.replace(/\s+/g, ' ').trim(); }, sel);
  const asked = () => server.dossierRequests.length;
  check('private file opens redacted, with the warning and the hosts’ confirmation wording', (await state()) === 'redacted' && dossier.includes('For your eyes only') && dossier.includes('Reading another guest’s private file could compromise the investigation and spoil the mystery for everyone.') && dossier.includes(WORDING.confirmation) && /Unredact confidential information/i.test(dossier));
  const redacted = await page.evaluate((s) => {
    const body = document.querySelector(`${s} [data-private-body]`);
    return { headings: [...body.querySelectorAll('.private-heading')].map((h) => h.textContent.trim()), bars: body.querySelectorAll('.rw').length, filled: [...body.querySelectorAll('.rw')].filter((bar) => bar.textContent).length, hidden: body.getAttribute('aria-hidden') };
  }, priv);
  check('redacted: blank bars under the hosts’ four headings, hidden from screen readers', redacted.headings.join('|') === WORDING.privateLabels.join('|') && redacted.bars > 150 && redacted.filled === 0 && redacted.hidden === 'true' && (await bodyOf()) === '', JSON.stringify(redacted));
  check('redacted: the private file has not been asked for, let alone delivered', asked() === 0);
  check('redacted: text cannot be found in the page, by selecting everything, or by a screen reader', await (async () => {
    const inPage = await page.evaluate((p) => document.documentElement.outerHTML.includes(p) || document.body.innerText.includes(p), phrase);
    const selected = await page.evaluate(() => { getSelection().selectAllChildren(document.querySelector('#dossier-kitty-adams')); const t = getSelection().toString(); getSelection().removeAllRanges(); return t; });
    const tree = JSON.stringify(await page.accessibility.snapshot({ interestingOnly: false }));
    return !inPage && !selected.includes(phrase) && !tree.includes(phrase);
  })());
  check('redacted: keyboard focus never lands on the concealed part', await (async () => {
    await page.focus('#dossier-kitty-adams [data-dossier-back]');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((s) => document.querySelector(`${s} [data-private-body]`).contains(document.activeElement), priv)) return false;
    }
    return true;
  })());
  await page.evaluate((s) => document.querySelector(`${s} [data-private-gate] button`).scrollIntoView({ block: 'center', behavior: 'instant' }), priv);
  await page.click(`${priv} [data-private-gate] button`);
  await sleep(300);
  check('unredacting without ticking the confirmation is refused, with a reason, and nothing is fetched', (await state()) === 'redacted' && (await visible(page, `${priv} [data-private-error]`)) && (await bodyOf()) === '' && asked() === 0 && (await page.evaluate((s) => document.activeElement === document.querySelector(`${s} [data-private-confirm]`), priv)));
  // By keyboard: Space ticks the box, Enter on the button opens the file.
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction((s) => document.querySelector(s).dataset.state === 'revealing', { timeout: 3000 }, priv).catch(() => {});
  const revealing = await page.evaluate((s) => ({ state: document.querySelector(s).dataset.state, height: document.querySelector(`${s} [data-private-body]`).getBoundingClientRect().height, hidden: document.querySelector(`${s} [data-private-body]`).getAttribute('aria-hidden') }), priv);
  check('ticking the box and pressing the button (by keyboard) starts the unredaction', revealing.state === 'revealing' && revealing.hidden === 'true');
  await page.waitForFunction((s) => document.querySelector(s).dataset.state === 'revealed', { timeout: 8000 }, priv).catch(() => {});
  const revealed = await page.evaluate((s) => {
    const body = document.querySelector(`${s} [data-private-body]`);
    return { state: document.querySelector(s).dataset.state, text: body.textContent.replace(/\s+/g, ' ').trim(), hidden: body.getAttribute('aria-hidden'), height: body.getBoundingClientRect().height, gate: document.querySelector(`${s} [data-private-gate]`).hidden, reseal: !document.querySelector(`${s} [data-private-after]`).hidden, rounds: [...body.querySelectorAll('.private-list--rounds li .private-lead')].map((el) => el.textContent.trim()), names: [...body.querySelectorAll('.private-list--who li .private-lead')].map((el) => el.textContent.trim()) };
  }, priv);
  check('unredacted: backstory, what you want, who you know and what to expect, word for word', revealed.state === 'revealed' && tight(revealed.text) === expectedFile('kitty-adams'), revealed.text.slice(0, 80));
  check('unredacted: six round previews, each numbered, and each acquaintance with the guest’s real name in brackets', revealed.rounds.length === 6 && revealed.rounds.every((lead, i) => lead.startsWith(`Round ${i + 1}. `)) && revealed.names.length > 0 && revealed.names.every((name) => /“.+” .+ \(.+\)$/.test(name)), JSON.stringify(revealed.rounds));
  check('unredacted: readable by screen readers, warning replaced by the reseal option', revealed.hidden === null && revealed.gate && revealed.reseal);
  check('the bars sit exactly over the words (nothing jumps as they lift)', Math.abs(revealed.height - revealing.height) < 2, `${revealing.height} then ${revealed.height}`);
  const delivery = server.dossierRequests.at(-1);
  check('exactly one file was asked for: this guest’s own, by its address', asked() === 1 && delivery.path === '/confidential/kitty-adams' && delivery.method === 'POST' && delivery.status === 200);
  check('the file is sent so that no browser, proxy or search engine keeps it', /no-store/.test(delivery.headers['cache-control']) && /noindex/.test(delivery.headers['x-robots-tag']));
  check('revealing one dossier reveals no other', await page.evaluate(() => [...document.querySelectorAll('[data-private]')].filter((el) => el.dataset.state !== 'redacted').length === 1 && [...document.querySelectorAll('[data-private-body]')].filter((el) => el.querySelector('.private-text')?.textContent.trim()).length === 1));
  check('names in the file are plain text: no link leads into another guest’s dossier', await page.evaluate((s) => document.querySelectorAll(`${s} [data-private-body] a`).length === 0, priv));
  await page.evaluate((s) => document.querySelector(`${s} [data-private-reseal]`).scrollIntoView({ block: 'center', behavior: 'instant' }), priv);
  await page.click(`${priv} [data-private-reseal]`);
  await page.waitForFunction((s) => document.querySelector(s).dataset.state === 'redacted', { timeout: 4000 }, priv).catch(() => {});
  check('reseal: the text is removed from the page again and the confirmation is cleared', (await state()) === 'redacted' && (await bodyOf()) === '' && !(await page.evaluate((p) => document.documentElement.outerHTML.includes(p), phrase)) && (await page.evaluate((s) => !document.querySelector(`${s} [data-private-confirm]`).checked && !document.querySelector(`${s} [data-private-gate]`).hidden, priv)));
  // Reveal again, then leave: a dossier never stays open behind the guest.
  await page.click(`${priv} [data-private-confirm]`);
  await page.click(`${priv} [data-private-gate] button`);
  await page.waitForFunction((s) => document.querySelector(s).dataset.state === 'revealed', { timeout: 8000 }, priv).catch(() => {});
  check('a resealed file is not kept: opening it again asks for it afresh', asked() === 2 && (await state()) === 'revealed');
  await page.evaluate(() => (location.hash = '#dossier-sam-spade'));
  await sleep(600);
  check('opening another dossier: it starts redacted, and the one left behind is sealed again', (await page.evaluate(() => document.querySelector('#dossier-sam-spade [data-private]').dataset.state)) === 'redacted' && (await bodyOf('#dossier-sam-spade [data-private]')) === '' && (await bodyOf()) === '' && !(await page.evaluate((p) => document.documentElement.outerHTML.includes(p), phrase)) && asked() === 2);
  await page.evaluate(() => (location.hash = '#dossier-kitty-adams'));
  await sleep(600);
  check('coming back to a dossier: it is redacted again', (await state()) === 'redacted' && (await bodyOf()) === '');

  // A slow connection: the guest ticks, then changes dossier before the file arrives.
  server.setDelay(900);
  await page.evaluate((s) => { document.querySelector(`${s} [data-private-confirm]`).click(); document.querySelector(`${s} [data-private-gate]`).requestSubmit(); }, priv);
  await sleep(150);
  const waiting = await page.evaluate((s) => ({ state: document.querySelector(s).dataset.state, disabled: document.querySelector(`${s} [data-private-submit]`).disabled, label: document.querySelector(`${s} [data-private-submit]`).textContent.trim() }), priv);
  check('while a file is on its way the button says so and cannot be pressed twice', waiting.state === 'opening' && waiting.disabled && /Opening the file/.test(waiting.label));
  await page.evaluate(() => { window.__seen = false; const timer = setInterval(() => { if (document.documentElement.outerHTML.includes('Sample kitty-adams')) window.__seen = true; }, 20); setTimeout(() => clearInterval(timer), 2500); location.hash = '#dossier-sam-spade'; });
  await sleep(1800);
  server.setDelay(0);
  check('a file that arrives after the guest has moved on is discarded: no flash of another player’s text', (await page.evaluate(() => window.__seen)) === false && (await page.evaluate(() => document.querySelector('#dossier-sam-spade [data-private]').dataset.state)) === 'redacted' && (await bodyOf('#dossier-sam-spade [data-private]')) === '' && (await bodyOf()) === '');

  // Failing closed: a file that has not been supplied, and a server that cannot answer.
  const sam = '#dossier-sam-spade [data-private]';
  const attempt = async () => {
    await page.evaluate((s) => { const box = document.querySelector(`${s} [data-private-confirm]`); if (!box.checked) box.click(); document.querySelector(`${s} [data-private-gate]`).requestSubmit(); }, sam);
    await sleep(500);
    return page.evaluate((s) => ({ state: document.querySelector(s).dataset.state, error: document.querySelector(`${s} [data-private-error]`).hidden ? '' : document.querySelector(`${s} [data-private-error]`).textContent.trim(), gate: !document.querySelector(`${s} [data-private-gate]`).hidden, usable: !document.querySelector(`${s} [data-private-submit]`).disabled }), sam);
  };
  server.setProvider(() => null);
  const missing = await attempt();
  check('if a private file has not been supplied the dossier stays redacted and says so', missing.state === 'redacted' && /has not reached the archive/.test(missing.error) && missing.gate && missing.usable && (await bodyOf(sam)) === '', JSON.stringify(missing));
  server.setProvider(() => { throw new Error('unavailable'); });
  const broken = await attempt();
  check('if the file cannot be fetched the dossier stays redacted, says so, and can be tried again', broken.state === 'redacted' && /could not be opened/.test(broken.error) && broken.usable && (await bodyOf(sam)) === '', JSON.stringify(broken));
  server.setProvider();
  check('after a refusal the box stays ticked, ready to try again', await page.evaluate((s) => document.querySelector(`${s} [data-private-confirm]`).checked, sam));
  await page.evaluate((s) => document.querySelector(`${s} [data-private-gate]`).requestSubmit(), sam);
  await page.waitForFunction((s) => document.querySelector(s).dataset.state === 'revealed', { timeout: 8000 }, sam).catch(() => {});
  check('trying again once the file is available opens it', (await page.evaluate((s) => document.querySelector(s).dataset.state, sam)) === 'revealed' && (await page.evaluate((s) => document.querySelector(`${s} [data-private-body]`).textContent, sam).then(tight)) === expectedFile('sam-spade'));
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  check('refreshing the page seals the dossier again', (await page.evaluate(() => !document.querySelector('#dossier-sam-spade').hidden && document.querySelector('#dossier-sam-spade [data-private]').dataset.state === 'redacted')) && (await bodyOf(sam)) === '' && !(await page.evaluate(() => document.documentElement.outerHTML.includes('Sample sam-spade'))));
  await page.evaluate(() => (location.hash = '#archives'));
  await sleep(300);
  await page.evaluate(() => (location.hash = '#dossier-kitty-adams'));
  await sleep(600);

  await page.click('#dossier-kitty-adams [data-dossier-back]');
  await sleep(500);
  check('"Return to the register" closes the dossier and returns to the archive', await page.evaluate(() => location.hash === '#archives' && document.querySelector('#dossier-kitty-adams').hidden && !document.querySelector('main').inert));
  check('focus returns to the file that was opened', await page.evaluate(() => document.activeElement?.matches('a.file-card[href="#dossier-kitty-adams"]')));
  await page.goBack();
  await sleep(400);
  check('browser back and forward reopen and close the dossier correctly', await page.evaluate(() => !document.querySelector('#dossier-kitty-adams').hidden));
  await page.keyboard.press('Escape');
  await sleep(300);
  check('Escape closes the dossier', await page.evaluate(() => document.querySelector('#dossier-kitty-adams').hidden));

  // ---------- Dress for the Decade ----------
  const boards = await page.evaluate(() => [...document.querySelectorAll('[data-board]')].map((b) => ({ id: b.id, plates: b.querySelectorAll('[data-plate]').length, marked: /Placeholder plates/.test(b.textContent), images: b.querySelectorAll('img').length, described: [...b.querySelectorAll('img')].every((img) => img.alt.length > 40) })));
  const BOARDS = JSON.parse(readFileSync('src/content/moodboards.json', 'utf8')).boards;
  check('three mood boards, each showing the host’s photographs or, until supplied, marked placeholder plates', boards.length === 3 && BOARDS.every((b, i) => (b.images.length ? boards[i].plates === b.images.length && boards[i].images === b.images.length && !boards[i].marked && boards[i].described : boards[i].plates === b.placeholders.length && boards[i].images === 0 && boards[i].marked)), JSON.stringify(boards));
  check('The Velvet Cellar board: ten photographs, the host’s chosen picture first and full width', await page.evaluate(async () => {
    const board = document.querySelector('#board-cellar');
    const first = board.querySelector('.plate-item img');
    first.scrollIntoView({ block: 'center', behavior: 'instant' });
    await first.decode().catch(() => {});
    const list = board.querySelector('.plates').getBoundingClientRect();
    return board.classList.contains('board--first') && board.querySelectorAll('.plate-item img').length === 10 && /mantelpiece/.test(first.alt) && first.naturalWidth > 0 && Math.abs(first.getBoundingClientRect().width - list.width) < 2;
  }));
  await page.click('#board-cellar [data-plate]');
  await sleep(500);
  check('a photograph opens enlarged, with its description', await page.evaluate(() => { const g = document.querySelector('[data-gallery]'); const img = g.querySelector('img'); return g.open && img && /mantelpiece/.test(img.alt); }) && (await text(page, '[data-gallery-count]')) === '1 of 10');
  await page.click('[data-gallery-close]');
  await sleep(300);
  check('boards run in the host’s order: The Velvet Cellar, the Gentlemen, the Ladies', boards.map((b) => b.id).join(' ') === 'board-cellar board-gentlemen board-ladies' && (await page.evaluate(() => [...document.querySelectorAll('[data-board] h3')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()).join('|'))).replace(/(\S+)\s+\1/g, '$1').includes('Gentlemen'));
  const total = boards[1].plates;
  await page.evaluate(() => document.querySelector('#board-gentlemen [data-plate]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('#board-gentlemen [data-plate]');
  await sleep(500);
  check('selecting a plate opens the enlarged view', (await page.evaluate(() => document.querySelector('[data-gallery]').open)) && (await text(page, '[data-gallery-count]')) === `1 of ${total}`);
  await page.click('[data-gallery-next]');
  await sleep(500);
  check('next moves to the following plate', (await text(page, '[data-gallery-count]')) === `2 of ${total}`);
  await page.keyboard.press('ArrowRight');
  await sleep(500);
  check('arrow keys move between plates', (await text(page, '[data-gallery-count]')) === `3 of ${total}`);
  await page.evaluate(() => { const t = document.querySelector('[data-gallery-track]'); t.scrollTo({ left: t.clientWidth * 5, behavior: 'instant' }); });
  await sleep(500);
  check('swiping (scrolling) the view updates the position', (await text(page, '[data-gallery-count]')) === `6 of ${total}`);
  await page.click('[data-gallery-close]');

  // ---------- Radio, noticeboard, questions, sealed sections ----------
  const radio = await page.evaluate(() => ({
    records: document.querySelectorAll('.record').length,
    buttons: [...document.querySelectorAll('.radio a.btn')].map((a) => ({ text: a.childNodes[0].textContent.trim(), href: a.href, target: a.target, rel: a.rel, record: a.closest('.record').className })),
    awaiting: document.querySelectorAll('.radio .is-awaiting').length,
    note: document.querySelector('.record--after-hours .record-note')?.textContent.trim(),
    noteBelowButton: (() => { const n = document.querySelector('.record--after-hours .record-note'); const b = document.querySelector('.record--after-hours a.btn'); return n && b && n.getBoundingClientRect().top >= b.getBoundingClientRect().bottom; })(),
    gramophoneNote: document.querySelector('.record--gramophone .record-note'),
    audio: document.querySelectorAll('audio, iframe, video, embed').length,
  }));
  check('two playlists, each with the host’s button wording and her Spotify link', radio.records === 2 && radio.awaiting === 0 && radio.buttons.length === 2 &&
    radio.buttons[0].text === 'Listen to The Gramophone' && radio.buttons[0].href === 'https://open.spotify.com/playlist/5n2F5zAvRoT4II9YKupx8s' && /gramophone/.test(radio.buttons[0].record) &&
    radio.buttons[1].text === 'Listen to After Hours' && radio.buttons[1].href === 'https://open.spotify.com/playlist/1t5P9HNkWKBWzx1d1JBhVt' && /after-hours/.test(radio.buttons[1].record), JSON.stringify(radio.buttons));
  check('playlist buttons open Spotify in a new tab, safely', radio.buttons.every((b) => b.target === '_blank' && /noopener/.test(b.rel)));
  check('After Hours carries the host’s note beneath its button; the Gramophone has none', radio.note === SITE.playlists.afterHours.note && /Spotify collaboration invitation shared in our group chat/.test(radio.note) && !/Once the mystery/.test(radio.note) && radio.noteBelowButton && !radio.gramophoneNote);
  check('the Radio embeds no players and has no song request form', radio.audio === 0 && (await page.evaluate(() => document.querySelectorAll('.radio form, .radio input').length)) === 0);
  const NOTICES = JSON.parse(readFileSync('src/content/notices.json', 'utf8')).notices;
  const notices = await page.evaluate(() => [...document.querySelectorAll('.notice')].map((n) => ({ title: n.querySelector('h3').textContent.trim(), date: n.querySelector('time').getAttribute('datetime'), stamp: n.querySelector('.notice-stamp')?.textContent.trim() ?? '', closing: n.querySelector('.notice-closing')?.textContent.trim(), italic: getComputedStyle(n.querySelector('.notice-closing')).fontStyle, link: n.querySelector('.notice-link')?.getAttribute('href'), linkText: n.querySelector('.notice-link')?.textContent.trim(), body: [...n.querySelectorAll('.notice-body:not(.notice-closing)')].map((el) => el.textContent.trim()).join('\n\n'), text: n.textContent })));
  check('noticeboard: the new telegram first, then the word of caution, each word for word', notices.length === 2 && NOTICES.every((n, i) => notices[i].title === n.title && notices[i].date === n.date && notices[i].body === n.body && notices[i].closing === n.closing && notices[i].link === n.link.url && notices[i].linkText === n.link.label) && notices[0].title === 'Your file is ready' && notices[0].date === '2026-12-16' && notices[0].linkText === 'Find your character dossier' && notices[1].title === 'A Word of Caution…');
  check('noticeboard: the expired RSVP notice is gone, and no notice asks for a reply', !notices.some((n) => /An Invitation Has Arrived|Reserve your place|28th November/.test(n.text)) && (await page.evaluate(() => document.querySelectorAll('.notice [data-rsvp-open]').length)) === 0);
  check('noticeboard: only the telegram carries the Important stamp, and each closing sentence is in italics', notices[0].stamp === 'Important' && notices[1].stamp === '' && notices.every((n) => n.italic === 'italic'));
  for (const index of [0, 1]) {
    await page.evaluate(() => { history.replaceState(null, '', '#noticeboard'); });
    await page.evaluate((i) => document.querySelectorAll('.notice-link')[i].scrollIntoView({ block: 'center', behavior: 'instant' }), index);
    await sleep(400);
    await (await page.$$('.notice-link'))[index].click();
    const atArchives = await page.waitForFunction(() => location.hash === '#archives' && Math.abs(document.querySelector('#archives').getBoundingClientRect().top) < 160, { timeout: 8000 }).then(() => true, () => false);
    check(`noticeboard: the ${index ? 'second' : 'first'} notice’s link goes to the Confidential Archives`, atArchives, await page.evaluate(() => `${location.hash} ${Math.round(document.querySelector('#archives').getBoundingClientRect().top)}`));
  }
  const faqs = await page.evaluate(() => document.querySelectorAll('.ledger-entry').length);
  const FAQS = JSON.parse(readFileSync('src/content/faqs.json', 'utf8'));
  const asked14 = await page.evaluate(() => [...document.querySelectorAll('.ledger-entry')].map((el) => ({ q: el.querySelector('.ledger-question').textContent.replace(/\s+/g, ' ').trim(), a: el.querySelector('.ledger-answer').textContent.replace(/\s+/g, ' ').trim() })));
  check('the hosts’ fifteen questions and answers, in their order and word for word', faqs === 15 && FAQS.length === 15 && FAQS.every((f, i) => asked14[i].q === f.question && asked14[i].a === f.answer));
  const pageText = await page.evaluate(() => document.body.textContent.replace(/\s+/g, ' '));
  check('nothing on the page still promises a booklet in advance or online', !/booklet (will be )?released|released here|receive your individual character booklet|Before the event, you will receive|Booklet sealed|Further Correspondence|download your booklet/i.test(pageText) && /pocket booklet/.test(pageText));
  check('the rooms in use are explained: most of the house, not the bedrooms, with clues possibly in the hallways', asked14.some((f) => f.q === 'Which rooms are we using?' && /not the bedrooms/.test(f.a) && /round table will be in the main room/.test(f.a) && /upstairs kitchen/.test(f.a) && /garden is the smoking area/.test(f.a)) && asked14.some((f) => f.q === 'Where can I look for clues?' && /hallways/.test(f.a) && /Bedrooms, cupboards, drawers/.test(f.a)) && /in most rooms of the house/.test(pageText) && !/every room of the house/.test(pageText));
  check('guests are pointed to their character dossier, not to a portrait gallery that does not exist', !/find your portrait/i.test(pageText) && /Find your character dossier/.test(pageText));
  check('Friday’s times agree everywhere: doors at 7 pm, the mystery at 8 pm', /from 7 pm on Friday 18 December/.test(pageText) && /Doors open at seven on Friday/.test(pageText) && /The mystery starts at 8/.test(pageText) && !/8\.30|half past|7\.30/.test(pageText));
  await page.evaluate(() => document.querySelector('.ledger-entry summary').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.click('.ledger-entry summary');
  check('a question opens to show its answer', await page.evaluate((answer) => document.querySelector('.ledger-entry').open && document.querySelector('.ledger-answer').textContent.includes(answer), FAQS[0].answer));
  await page.focus('.ledger-entry:nth-of-type(2) summary');
  await page.keyboard.press('Enter');
  check('questions open from the keyboard', await page.evaluate(() => document.querySelector('.ledger-entry:nth-of-type(2)').open));
  const sealed = await page.evaluate(() => ({ verdict: document.querySelector('#verdict').textContent, remember: document.querySelector('#remember').textContent, links: document.querySelectorAll('#verdict a, #remember a').length, html: document.documentElement.innerHTML }));
  check('The Final Verdict is sealed: no voting link, code or result exists in the page', /Verdict Remains Sealed/i.test(sealed.verdict) && sealed.links === 0 && !/forms\.gle|docs\.google\.com\/forms/.test(sealed.html) && (await page.evaluate(() => document.querySelectorAll('#verdict img, #verdict canvas, #verdict svg.qr').length)) === 0 && SITE.voting.active === false && SITE.voting.formUrl === '');
  check('The Verdict says that phones come out when invited', /Keep phones tucked away until we invite you to vote/.test(sealed.verdict));
  await page.click('[data-nav-open]');
  await sleep(300);
  await page.click('[data-nav-menu] a[href="#verdict"]');
  check('The Verdict can be reached from the menu', await page.waitForFunction(() => location.hash === '#verdict' && !document.querySelector('[data-nav-menu]').open && Math.abs(document.querySelector('#verdict').closest('section').getBoundingClientRect().top) < 140, { timeout: 6000 }).then(() => true, () => false));
  check('A Night to Remember is sealed until after the party', /album opens after the party/.test(sealed.remember));
  check('no script errors during use', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ---------- The countdown at the hour ----------
{
  const { context, page } = await visitor({ before: () => { const real = Date.now; Date.now = () => Date.parse('2026-12-18T19:00:05Z') + (real() % 1000); } });
  check('at 7 pm on the night the countdown gives way to "The doors are open"', (await visible(page, '[data-countdown-open]')) && !(await visible(page, '[data-countdown-running]')) && /Doors Are Open/i.test(await text(page, '[data-countdown-open]')));
  await context.close();
}

// ---------- Music ----------
{
  const MUSIC = SITE.music;
  check('the music file is part of the site and under 5 MB', existsSync(join(dir, 'audio', MUSIC.file)) && statSync(join(dir, 'audio', MUSIC.file)).size < 5 * 1024 * 1024);
  // A first-time guest: sealed invitation, no sound until the seal is broken.
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewport({ width: 390, height: 760, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => { window.__plays = 0; const real = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__plays++; window.__track = this; return real.call(this); }; });
  await page.goto(server.base, { waitUntil: 'networkidle0' });
  const music = () => page.evaluate(() => ({ state: document.documentElement.dataset.music, plays: window.__plays, paused: window.__track ? window.__track.paused : null, loop: window.__track?.loop, src: window.__track?.src, pressed: document.querySelector('[data-music-toggle]').getAttribute('aria-pressed'), label: document.querySelector('[data-music-label]').textContent, saved: localStorage.getItem('velvet-cellar:music') }));
  const before = await music();
  check('sealed: no music yet, and the sound button is out of sight', before.plays === 0 && before.state === 'paused' && !(await visible(page, '[data-music-toggle]')));
  await page.click('[data-open]');
  await page.waitForFunction(() => document.documentElement.dataset.music === 'playing', { timeout: 5000 }).catch(() => {});
  const started = await music();
  check('breaking the seal starts the music, looping', started.state === 'playing' && started.plays === 1 && started.paused === false && started.loop === true && started.src.endsWith(`audio/${MUSIC.file}`), JSON.stringify(started));
  check('the sound button appears and says how to turn it off', (await visible(page, '[data-music-toggle]')) && started.pressed === 'true' && started.label === 'Turn the music off');
  check('during the opening, the sound button keeps clear of the skip button', await page.evaluate(() => { const b = document.querySelector('[data-music-toggle]').getBoundingClientRect(); const k = document.querySelector('[data-skip]').getBoundingClientRect(); return k.width === 0 || k.right <= b.left || k.left >= b.right || k.bottom <= b.top || k.top >= b.bottom; }));
  await page.waitForFunction(() => document.documentElement.dataset.invite === 'opened', { timeout: 12000 }).catch(() => {});
  check('the music reaches the host’s volume', await page.evaluate((v) => new Promise((resolve) => setTimeout(() => resolve(Math.abs(window.__track.volume - v) < 0.01), 1200)), MUSIC.volume));
  const size = await page.evaluate(() => { const r = document.querySelector('[data-music-toggle]').getBoundingClientRect(); return { w: r.width, h: r.height, right: innerWidth - r.right, bottom: innerHeight - r.bottom }; });
  check('the sound button is large enough to tap and sits clear of the screen edge', size.w >= 44 && size.h >= 44 && size.right >= 8 && size.bottom >= 8, JSON.stringify(size));
  check('the sound button does not cover the invitation controls', await page.evaluate(() => { const b = document.querySelector('[data-music-toggle]').getBoundingClientRect(); return [...document.querySelectorAll('[data-viewer-control]')].every((el) => { const r = el.getBoundingClientRect(); return r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom; }); }));
  await page.click('[data-music-toggle]');
  await sleep(300);
  const off = await music();
  check('the button turns the music off, and the choice is remembered', off.state === 'paused' && off.paused === true && off.pressed === 'false' && off.label === 'Turn the music on' && off.saved === 'off');
  await page.click('[data-music-toggle]');
  await page.waitForFunction(() => document.documentElement.dataset.music === 'playing', { timeout: 5000 }).catch(() => {});
  const on = await music();
  check('the button turns it back on', on.state === 'playing' && on.saved === 'on');
  // Opening a Spotify playlist pauses the site's own music.
  await page.evaluate(() => { const link = document.querySelector('.radio a[data-music-pause]'); link.addEventListener('click', (e) => e.preventDefault()); link.click(); });
  await sleep(300);
  check('opening a Spotify playlist pauses the music', (await music()).state === 'paused' && (await music()).saved === 'on');
  // The dossier view keeps the button in reach.
  await page.evaluate(() => (location.hash = '#dossier-kitty-adams'));
  await sleep(600);
  check('the sound button stays in reach inside a dossier', await page.evaluate(() => { const b = document.querySelector('[data-music-toggle]'); const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(top); }));
  // Returning with the music switched off: breaking the seal again stays silent.
  await page.evaluate(() => { localStorage.setItem('velvet-cellar:music', 'off'); localStorage.removeItem('velvet-cellar:invitation-opened'); });
  await page.goto(server.base, { waitUntil: 'networkidle0' });
  await page.click('[data-open]');
  await sleep(800);
  check('a guest who turned the music off is not played it again', (await music()).plays === 0 && (await music()).state === 'paused');
  check('no script errors with music', errors.length === 0, errors.join(' | '));
  await context.close();

  // A returning guest (invitation already opened, music never switched off): it joins in at their first tap.
  const back = await visitor({ before: () => { window.__plays = 0; const real = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__plays++; return real.call(this); }; } });
  check('returning guest: silent until they touch the page', (await back.page.evaluate(() => window.__plays)) === 0);
  await back.page.click('#welcome');
  await back.page.waitForFunction(() => document.documentElement.dataset.music === 'playing', { timeout: 5000 }).catch(() => {});
  check('returning guest: the music joins in at their first tap', await back.page.evaluate(() => document.documentElement.dataset.music === 'playing' && window.__plays === 1));
  const credit = await back.page.evaluate(() => { const p = document.querySelector('.footer-credit'); return p ? { text: p.textContent.replace(/\s+/g, ' ').trim(), links: [...p.querySelectorAll('a')].map((a) => a.href) } : null; });
  check('the footer credits the track, its composer and its licence', credit && credit.text.includes(`“${MUSIC.title}” by ${MUSIC.artist}`) && credit.text.includes(MUSIC.licence) && credit.links.some((l) => l.startsWith(MUSIC.creditUrl)) && credit.links.includes(MUSIC.licenceUrl), JSON.stringify(credit));
  await back.context.close();
}

// ---------- A dossier address opened directly, and addresses that no longer exist ----------
{
  const { context, page } = await visitor({ hash: '#dossier-kitty-adams' });
  await sleep(400);
  check('a dossier address opens that dossier directly', await page.evaluate(() => !document.querySelector('#dossier-kitty-adams').hidden));
  check('opened directly, it is still redacted and nothing has been fetched for it', await page.evaluate(() => document.querySelector('#dossier-kitty-adams [data-private]').dataset.state === 'redacted' && !document.querySelector('#dossier-kitty-adams [data-private-body] .private-text')?.textContent.trim()));
  await context.close();
  for (const slug of [...RETIRED, 'nobody-at-all']) {
    const before = server.dossierRequests.length;
    const old = await visitor({ hash: `#dossier-${slug}` });
    await sleep(400);
    check(`an address for a file that is not in the register (${slug === 'nobody-at-all' ? 'mistyped' : 'retired'}) lands safely on the register`, (await old.page.evaluate(() => location.hash === '#archives' && !document.documentElement.dataset.view && [...document.querySelectorAll('[data-dossier]')].every((el) => el.hidden) && !document.querySelector('main').inert && Math.abs(document.querySelector('#archives').getBoundingClientRect().top) < 140)) && server.dossierRequests.length === before && old.errors.length === 0);
    await old.context.close();
  }
  for (const g of GUESTS.filter((_, i) => i % 5 === 0)) {
    const direct = await visitor({ hash: `#dossier-${g.slug}` });
    await sleep(300);
    check(`retained link still works: #dossier-${g.slug}`, await direct.page.evaluate((id) => !document.getElementById(id).hidden && location.hash === `#${id}`, `dossier-${g.slug}`));
    await direct.context.close();
  }
}

// ---------- Every dossier against its record (with reduced motion, so the reveal is immediate) ----------
{
  const { context, page, errors } = await visitor({ width: 820, height: 1100 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const wrong = [];
  const withheldShown = [];
  for (const g of GUESTS) {
    const id = `#dossier-${g.slug}`;
    const sample = SAMPLE.guests.find((x) => x.slug === g.slug);
    await page.evaluate((hash) => (location.hash = hash), id);
    await page.waitForFunction((s) => !document.querySelector(s).hidden && document.querySelectorAll(`${s} .rw`).length > 0, { timeout: 4000 }, id).catch(() => {});
    const before = await page.evaluate((s) => {
      const el = document.querySelector(s);
      const fact = (label) => [...el.querySelectorAll('.dossier-facts div')].find((d) => d.querySelector('dt').textContent.trim() === label)?.querySelector('dd').textContent.trim();
      const body = el.querySelector('[data-private-body]').cloneNode(true);
      body.querySelectorAll('.private-heading').forEach((h) => h.remove());
      return { title: el.querySelector('h2 .sr-only').textContent.trim(), guest: fact('Guest'), role: fact('Occupation'), status: fact('Status'), story: el.querySelector('.public-story')?.textContent.replace(/\s+/g, ' ').trim(), recipient: el.querySelector('.private-head .typed').textContent.trim(), body: body.textContent.replace(/\s+/g, ' ').trim(), all: el.textContent, alt: el.querySelector('.dossier-portrait img')?.alt ?? '' };
    }, id);
    await page.evaluate((s) => { document.querySelector(`${s} [data-private-confirm]`).click(); document.querySelector(`${s} [data-private-gate]`).requestSubmit(); }, id);
    await page.waitForFunction((s) => document.querySelector(`${s} [data-private]`).dataset.state === 'revealed', { timeout: 4000 }, id).catch(() => {});
    const after = await page.evaluate((s) => ({ text: document.querySelector(`${s} [data-private-body]`).textContent.replace(/\s+/g, ' ').trim(), others: [...document.querySelectorAll('[data-private-body]')].filter((b) => !b.closest(s) && b.textContent.trim()).length }), id);
    const ok =
      before.title === g.character && before.guest === g.guest && before.role === (g.publicRole || 'Withheld') && before.status === WORDING.dossierStatus && before.story === `“${g.publicStory}”` &&
      before.recipient === `Classified. Recipient: ${g.guest}` && before.body === '' && tight(after.text) === expectedFile(g.slug) && after.others === 0 && server.dossierRequests.at(-1).path === `/confidential/${g.slug}`;
    if (!ok) wrong.push(g.guest);
    // A fuller occupation (made up, in the sample) appears only once the file is open, never on the public sheet or the portrait.
    if (sample.occupation !== g.publicRole && (before.all.includes(sample.occupation) || before.alt.includes(sample.occupation) || !tight(after.text).startsWith(tight(`Role on file ${sample.occupation}`)))) withheldShown.push(g.guest);
  }
  check('all 24 dossiers: right guest, character, public role and Public Story; redacted on opening; unredacting fetches and shows that guest’s own file and no other, word for word', wrong.length === 0, wrong.join(', '));
  check('a fuller occupation is shown only inside the open file, as “Role on file”', withheldShown.length === 0 && SAMPLE.guests.filter((x) => x.occupation !== x.publicRole).length === 2, withheldShown.join(', '));
  check('Freya’s stage directions are still set apart from the speech', await page.evaluate(() => [...document.querySelectorAll('#dossier-goldie-delaney .public-story .direction')].map((el) => el.textContent).join('|') === '[Smile slowly and sultrily]|[blow a kiss to the crowd]'));
  check('with reduced motion, reveal and reseal still work', await (async () => {
    const s = '#dossier-muscle-deluca [data-private]';
    await page.evaluate((sel) => document.querySelector(`${sel} [data-private-reseal]`).click(), s);
    await sleep(200);
    return page.evaluate((sel) => document.querySelector(sel).dataset.state === 'redacted' && !document.querySelector(`${sel} [data-private-body] .private-text`)?.textContent.trim(), s);
  })());
  const pictures = await page.evaluate(async () => {
    const out = [];
    for (const el of document.querySelectorAll('[data-dossier]')) {
      const img = el.querySelector('.dossier-portrait img');
      if (!img) { out.push({ id: el.id, missing: true }); continue; }
      el.hidden = false;
      await img.decode().catch(() => {});
      out.push({ id: el.id, ok: img.naturalWidth === 640 && img.naturalHeight === 800, alt: img.alt, src: img.currentSrc });
      el.hidden = true;
    }
    return out;
  });
  check('every dossier has its own portrait, upright and loading, described by character name only', pictures.length === 24 && GUESTS.every((g) => { const p = pictures.find((x) => x.id === `dossier-${g.slug}`); return p && p.ok && p.alt === `Portrait of ${g.character}` && p.src.includes(g.slug); }), JSON.stringify(pictures.filter((x) => !x.ok).slice(0, 4)));
  check('each portrait file is used by exactly one dossier', new Set(GUESTS.map((g) => g.portrait)).size === 24 && GUESTS.every((g) => g.portrait === `${g.slug}.jpg`));
  check('no script errors while opening every dossier', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ---------- A full-length file at phone, tablet and desktop widths ----------
for (const [label, width, height] of [['small phone', 360, 740], ['phone', 390, 844], ['tablet', 820, 1180], ['desktop', 1440, 900]]) {
  const { context, page } = await visitor({ width, height, hash: '#dossier-redemption-reynolds' });
  const s = '#dossier-redemption-reynolds';
  await page.waitForFunction((sel) => document.querySelectorAll(`${sel} .rw`).length > 0, { timeout: 4000 }, s).catch(() => {});
  const measure = () => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const body = el.querySelector('[data-private-body]');
    const sheet = el.querySelector('[data-private]').getBoundingClientRect();
    const inside = [...body.querySelectorAll('.rw, p, li, h4')].every((n) => { const r = n.getBoundingClientRect(); return r.left >= sheet.left - 1 && r.right <= sheet.right + 1; });
    const p = body.querySelector('p');
    return { overflow: el.scrollWidth > el.clientWidth + 1, inside, height: body.getBoundingClientRect().height, font: parseFloat(getComputedStyle(p).fontSize), measure: p.getBoundingClientRect().width, clipped: [...el.querySelectorAll('h2, h3, h4')].filter((h) => h.scrollWidth > h.clientWidth + 1).length };
  }, s);
  const before = await measure();
  await page.evaluate((sel) => { document.querySelector(`${sel} [data-private-confirm]`).click(); document.querySelector(`${sel} [data-private-gate]`).requestSubmit(); }, s);
  await page.waitForFunction((sel) => document.querySelector(`${sel} [data-private]`).dataset.state === 'revealing', { timeout: 3000 }, s).catch(() => {});
  const during = await measure();
  await page.waitForFunction((sel) => document.querySelector(`${sel} [data-private]`).dataset.state === 'revealed', { timeout: 8000 }, s).catch(() => {});
  const after = await measure();
  check(`${label}: a full-length file fits its sheet, redacted and open, with no sideways scroll or clipped heading`, !before.overflow && !after.overflow && before.inside && during.inside && after.inside && before.clipped === 0 && after.clipped === 0);
  check(`${label}: bars and text occupy the same lines`, Math.abs(during.height - after.height) < 2, `${during.height} then ${after.height}`);
  check(`${label}: text is a comfortable size and line length`, after.font >= 18 && after.measure / after.font <= 38, `${after.font}px, ${(after.measure / after.font).toFixed(1)}em`);
  check(`${label}: the dossier scrolls all the way to the last round preview and the booklet note`, await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.scrollTop = el.scrollHeight;
    const last = el.querySelector('.private-list--rounds li:last-child').getBoundingClientRect();
    const note = el.querySelector('.booklet-note').getBoundingClientRect();
    return last.height > 0 && note.bottom <= innerHeight + 1 && note.top > 0 && last.bottom < note.top;
  }, s));
  check(`${label}: the portrait keeps its shape`, await page.evaluate((sel) => { const img = document.querySelector(`${sel} .dossier-portrait img`); const r = img.getBoundingClientRect(); return Math.abs(r.width / r.height - 0.8) < 0.02; }, s));
  check(`${label}: checkbox and buttons are large enough to tap`, await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.querySelector('[data-private-reseal]').click();
    return [...el.querySelectorAll('.gate-check, .private-gate .btn, .private-after .btn, [data-dossier-back]')].every((n) => n.hidden || n.closest('[hidden]') || n.getBoundingClientRect().height >= 44);
  }, s));
  await context.close();
}

// ---------- The invitation with its correction, on small phones ----------
for (const [width, height] of [[360, 740], [390, 760], [820, 1180], [1440, 900]]) {
  const { context, page } = await visitor({ width, height });
  await sleep(300);
  const fit = await page.evaluate(() => {
    const box = (el) => el.getBoundingClientRect();
    const note = box(document.querySelector('.viewer-update'));
    const enter = box(document.querySelector('.enter'));
    const card = box(document.querySelector('[data-card-rig]'));
    const sound = box(document.querySelector('[data-music-toggle]'));
    const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
    return { shown: note.height > 0, fits: enter.bottom <= innerHeight + 1 && note.right <= innerWidth && note.left >= 0, clear: apart(note, card) && apart(note, enter) && apart(note, sound), card: Math.round(card.height) };
  });
  check(`${width}x${height}: the invitation, its correction and its buttons all fit one screen without overlapping`, fit.shown && fit.fits && fit.clear && fit.card >= 300, JSON.stringify(fit));
  await context.close();
}

// ---------- Desktop navigation ----------
{
  const { context, page } = await visitor({ width: 1440, height: 900 });
  await page.evaluate(() => document.querySelector('#welcome').scrollIntoView({ behavior: 'instant' }));
  await sleep(500);
  check('desktop: section links are shown inline, without a menu button', (await visible(page, '.nav-inline')) && !(await visible(page, '[data-nav-open]')));
  check('desktop: the RSVP shortcut sits in the bar beside the links', await visible(page, '.nav-rsvp'));
  await page.click('.nav-inline a[href="#radio"]');
  check('desktop: a navigation link goes to its section', await arrivesAt(page, '#radio'));
  await context.close();
}

// ---------- Layout at the representative sizes ----------
for (const [width, height] of [[360, 740], [390, 760], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
  const { context, page } = await visitor({ width, height });
  await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((img) => (img.loading = 'eager')));
  const layout = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const wide = [];
    const small = [];
    const clipped = [];
    for (const el of document.querySelectorAll('main *, .site-footer *')) {
      if (el.closest('dialog, [hidden], svg, .sr-only, .threshold')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.right > vw + 1 || r.left < -1) wide.push(`${el.tagName}.${el.className}`.slice(0, 60));
      if (el.matches('a, button, summary, input:not([type=hidden]):not([type=radio])') && (r.height < 44 || r.width < 44)) small.push(`${el.tagName}.${String(el.className).slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (el.matches('h2, h3, .display') && el.scrollWidth > el.clientWidth + 1) clipped.push(el.textContent.trim().slice(0, 30));
    }
    return { scrollX: document.documentElement.scrollWidth - vw, wide: [...new Set(wide)].slice(0, 5), small: small.slice(0, 5), clipped };
  });
  check(`${width}x${height}: no sideways scrolling, nothing outside the page`, layout.scrollX === 0 && layout.wide.length === 0, JSON.stringify(layout.wide));
  check(`${width}x${height}: no clipped headings`, layout.clipped.length === 0, layout.clipped.join(' | '));
  check(`${width}x${height}: every control is at least 44px to touch`, layout.small.length === 0, layout.small.join(' | '));
  await context.close();
}

await browser.close();
server.close();
console.log(`\nSite: ${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
