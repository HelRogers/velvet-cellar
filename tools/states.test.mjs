// Tests for the states the site can be in besides "dossiers launched":
//   live                    exactly as committed, with every private file supplied (RSVP closed)
//   launched-without-files  exactly as committed, but nothing supplied (must fail closed)
//   staged                  files supplied but the dossiers switched off (must fail closed)
//   voting-open             The Final Verdict open, pointing at a dummy address
// The main suite (site.test.mjs) covers the live content with the RSVP book reopened.
// Usage: node tools/check.mjs builds them all first; or node tools/states.test.mjs scratch/builds
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './serve.mjs';

const root = process.argv[2] || 'scratch/builds';
const DUMMY_FORM = 'https://example.org/dummy-voting-form';
const SITE = JSON.parse(readFileSync('src/content/site.json', 'utf8'));
const WORDING = JSON.parse(readFileSync('src/content/wording.json', 'utf8'));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++;
  if (!ok || process.argv.includes('--verbose')) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

async function open(build, { width = 390, height = 760, hash = '', privateFile } = {}) {
  const server = await startServer(join(root, build), { privateFile, onPost: () => 200 });
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => localStorage.setItem('velvet-cellar:invitation-opened', '1'));
  await page.goto(server.base + hash, { waitUntil: 'networkidle0' });
  return { server, page, errors, html: readFileSync(join(root, build, 'index.html'), 'utf8'), close: async () => { await context.close(); server.close(); } };
}
const pageText = (page) => page.evaluate(() => document.body.textContent.replace(/\s+/g, ' '));
const layoutOk = (page) => page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('main *, .site-footer *, .site-nav *')].filter((el) => { if (el.closest('dialog, [hidden], svg, .sr-only, .threshold')) return false; const r = el.getBoundingClientRect(); return r.width && r.height && (r.right > vw + 1 || r.left < -1); });
  return document.documentElement.scrollWidth - vw === 0 && wide.length === 0;
});

// ---------- The committed settings ----------
check('as committed: dossiers launched, RSVP closed (form still connected), voting and gallery sealed with no links', SITE.dossiers.launched === true && SITE.rsvp.open === false && SITE.rsvp.connected === true && SITE.voting.active === false && SITE.voting.formUrl === '' && SITE.gallery.active === false && SITE.gallery.albumUrl === '');

// ---------- Staged, and launched without files: both fail closed ----------
for (const build of ['staged', 'launched-without-files']) {
  const { server, page, errors, html, close } = await open(build, { hash: '#dossier-kitty-adams' });
  await sleep(400);
  const state = await page.evaluate(() => ({ open: !document.querySelector('#dossier-kitty-adams').hidden, gates: document.querySelectorAll('[data-private], [data-private-gate], [data-private-confirm]').length, pending: document.querySelector('#dossier-kitty-adams .private-pending')?.textContent.trim() ?? '', status: [...document.querySelectorAll('#dossier-kitty-adams .dossier-facts dd')].at(-1).textContent.trim(), cards: [...new Set([...document.querySelectorAll('.file-status')].map((el) => el.textContent.trim()))].join('|'), notices: [...document.querySelectorAll('.notice h3')].map((h) => h.textContent.trim()).join('|'), update: document.querySelectorAll('.viewer-update, .particulars-update, #invitation-update').length, practical: document.querySelector('.particulars-practical')?.textContent.trim() ?? '' }));
  check(`${build}: dossiers open, but there is no gate and nothing to unredact`, state.open && state.gates === 0 && /still being prepared/.test(state.pending), JSON.stringify(state));
  check(`${build}: no card or dossier claims a file is ready`, state.status === 'Identity revealed' && state.cards === 'Identity revealed' && !html.includes(WORDING.dossierStatus));
  check(`${build}: the launch telegram and the invitation correction are held back`, state.notices === 'A Word of Caution…' && state.update === 0 && !html.includes('Your file is ready') && !html.includes(WORDING.invitationUpdate));
  check(`${build}: the practical note and the 24-player register are still shown`, state.practical === WORDING.practical && (await page.evaluate(() => document.querySelectorAll('[data-archive-item]').length)) === 24);
  check(`${build}: no private file is asked for, and none would be given`, server.dossierRequests.length === 0 && (await page.evaluate(async () => (await fetch('/confidential/kitty-adams', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"confirmed":true}' })).status)) === 404);
  check(`${build}: no script errors`, errors.length === 0, errors.join(' | '));
  await close();
}

// ---------- RSVP closed ----------
for (const [width, height] of [[360, 740], [390, 760], [768, 1024], [1024, 768], [1440, 900]]) {
  const { server, page, errors, html, close } = await open('live', { width, height, privateFile: 'scratch/sample-private.json' });
  await page.evaluate(() => document.querySelector('#particulars').scrollIntoView({ behavior: 'instant' }));
  await sleep(500);
  const text = await pageText(page);
  const state = await page.evaluate(() => ({ openers: document.querySelectorAll('[data-rsvp-open], .nav-rsvp, .nav-menu-rsvp, .reserve').length, dialog: document.querySelectorAll('[data-rsvp-dialog], [data-rsvp-form]').length, closed: document.querySelector('[data-rsvp-closed]')?.textContent.replace(/\s+/g, ' ').trim() ?? '', rows: [...document.querySelectorAll('.particulars dt')].map((dt) => dt.textContent.trim()).join('|'), form: (() => { const f = document.querySelector('form[name="rsvp"]'); return f ? { hidden: f.hidden, fields: [...f.querySelectorAll('[name]')].map((el) => el.name).join(), shown: f.getBoundingClientRect().height } : null; })(), google: [...document.querySelectorAll('.desk-tools a')].find((a) => /google/.test(a.href))?.href ?? '' }));
  check(`RSVP closed (${width}px): no RSVP button remains in the bar, the menu, the particulars or a notice`, state.openers === 0 && state.dialog === 0, JSON.stringify(state));
  check(`RSVP closed (${width}px): the hosts’ late-changes line is shown instead`, state.closed.includes(WORDING.lateChanges) && /guest list is now closed/.test(state.closed));
  check(`RSVP closed (${width}px): the reply-by date is gone from the page and the calendar entries`, !/Kindly respond|28th November|Reserve your place/i.test(text) && state.rows === 'The Occasion|The Date|The Hour|The Establishment|The Attire' && !/respond/i.test(decodeURIComponent(state.google)) && !/respond/i.test(readFileSync(join(root, 'live', 'the-velvet-cellar.ics'), 'utf8')));
  check(`RSVP closed (${width}px): the form stays registered with Netlify (out of sight), so past replies are kept`, state.form && state.form.hidden && state.form.shown === 0 && state.form.fields === 'form-name,bot-field,name,attending,message' && /<form[^>]*name="rsvp"[^>]*data-netlify="true"/.test(html));
  if (width < 600) {
    await page.click('[data-nav-open]');
    await sleep(300);
    check('RSVP closed: the menu opens and works without the RSVP button', await page.evaluate(() => document.querySelector('[data-nav-menu]').open && document.querySelectorAll('[data-nav-menu] a').length === 8));
    await page.click('[data-nav-menu] a[href="#faqs"]');
    await sleep(900);
    check('RSVP closed: menu links still go to their sections', await page.evaluate(() => location.hash === '#faqs' && !document.querySelector('[data-nav-menu]').open));
  }
  check(`RSVP closed (${width}px): the invitation correction, dossiers and noticeboard are unaffected`, (await page.evaluate(() => document.querySelectorAll('#invitation-update').length === 1 && document.querySelectorAll('[data-private]').length === 24 && document.querySelectorAll('.notice').length === 2)));
  check(`RSVP closed (${width}px): layout holds, no sideways scroll`, await layoutOk(page));
  check(`RSVP closed (${width}px): every control is at least 44px to touch`, await page.evaluate(() => [...document.querySelectorAll('main a, main button, main summary, .site-footer a')].filter((el) => { if (el.closest('dialog, [hidden], .threshold')) return false; const r = el.getBoundingClientRect(); return r.width && r.height && (r.height < 44 || r.width < 44); }).length === 0));
  await page.evaluate(() => (location.hash = '#dossier-kitty-adams'));
  await page.waitForFunction(() => document.querySelectorAll('#dossier-kitty-adams .rw').length > 0, { timeout: 4000 }).catch(() => {});
  await page.evaluate(() => { document.querySelector('#dossier-kitty-adams [data-private-confirm]').click(); document.querySelector('#dossier-kitty-adams [data-private-gate]').requestSubmit(); });
  check(`live settings (${width}px): a dossier still opens and unredacts`, await page.waitForFunction(() => document.querySelector('#dossier-kitty-adams [data-private]').dataset.state === 'revealed' && document.querySelectorAll('#dossier-kitty-adams .private-list--rounds li').length === 6, { timeout: 8000 }).then(() => true, () => false));
  check(`RSVP closed (${width}px): nothing was sent, and there are no script errors`, server.posts.length === 0 && errors.length === 0, errors.join(' | '));
  await close();
}

// ---------- Voting open, with a dummy destination ----------
{
  const { page, errors, close } = await open('voting-open');
  const verdict = await page.evaluate(() => ({ heading: document.querySelector('#verdict h2').textContent.replace(/\s+/g, ' ').trim(), links: [...document.querySelectorAll('#verdict a')].map((a) => ({ href: a.href, target: a.target, rel: a.rel, text: a.textContent.trim() })), sealed: /Remains Sealed/i.test(document.querySelector('#verdict').textContent), gallery: document.querySelector('#remember').textContent, galleryLinks: document.querySelectorAll('#remember a').length, results: /result|tally|votes cast|winner/i.test(document.querySelector('#verdict').textContent) }));
  check('voting open (local test only): one button, to the dummy address, opening safely in a new tab', verdict.links.length === 1 && verdict.links[0].href === DUMMY_FORM && verdict.links[0].target === '_blank' && /noopener/.test(verdict.links[0].rel) && /Cast your vote/.test(verdict.links[0].text) && !verdict.sealed, JSON.stringify(verdict.links));
  check('voting open: no results or totals are shown', !verdict.results);
  check('voting open: the gallery stays sealed', /album opens after the party/.test(verdict.gallery) && verdict.galleryLinks === 0);
  check('voting open: no script errors', errors.length === 0, errors.join(' | '));
  await close();
  // And the build guests would get has no trace of it.
  for (const build of ['live', 'staged', 'rsvp-open']) {
    const html = readFileSync(join(root, build, 'index.html'), 'utf8');
    check(`${build}: voting is sealed and the dummy address is nowhere in the page`, !html.includes('example.org') && !/forms\.gle|docs\.google\.com\/forms/.test(html) && /Verdict Remains Sealed/i.test(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')) && !/Cast your vote/.test(html));
  }
}

await browser.close();
console.log(`\nOther states: ${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
