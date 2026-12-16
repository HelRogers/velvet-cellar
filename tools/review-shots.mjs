// Spoiler-free screenshots for review. The private part of every dossier shown here is
// made-up sample text (tools/sample-files.mjs), never a guest's real file.
// Usage: node tools/review-shots.mjs [dir] [outDir] [slug]
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { startServer } from './serve.mjs';
import { sampleFile } from './sample-files.mjs';

const dir = process.argv[2] || 'dist';
const out = process.argv[3] || 'shots/review';
const slug = process.argv[4] || 'kitty-adams';
mkdirSync(out, { recursive: true });
mkdirSync('scratch', { recursive: true });
writeFileSync('scratch/sample-private.json', JSON.stringify(sampleFile(JSON.parse(readFileSync('src/content/guests.json', 'utf8')))));
const server = await startServer(dir, { privateFile: 'scratch/sample-private.json' });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [name, width, height] of [['phone', 390, 844], ['tablet', 820, 1180], ['desktop', 1440, 900]]) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => localStorage.setItem('velvet-cellar:invitation-opened', '1'));
  await page.goto(server.base, { waitUntil: 'networkidle0' });
  await sleep(500);
  await page.screenshot({ path: `${out}/${name}-invitation.png` });
  for (const id of ['particulars', 'intrigue', 'archives', 'noticeboard', 'faqs', 'verdict']) {
    const el = await page.$(`#${id}`);
    if (!el) continue;
    await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((img) => (img.loading = 'eager')));
    await el.evaluate((node) => (node.closest('section') ?? node).scrollIntoView({ behavior: 'instant' }));
    await sleep(350);
    const section = await el.evaluateHandle((node) => node.closest('section') ?? node);
    await section.screenshot({ path: `${out}/${name}-${id}.png` });
  }
  // A dossier, redacted and then open, with sample text.
  await page.evaluate((s) => (location.hash = `#dossier-${s}`), slug);
  await sleep(900);
  const dossier = `#dossier-${slug}`;
  const full = async (file) => {
    const h = await page.evaluate((s) => document.querySelector(s).scrollHeight, dossier);
    await page.setViewport({ width, height: Math.min(h, 9000), deviceScaleFactor: 1 });
    await sleep(200);
    await page.screenshot({ path: `${out}/${name}-dossier-${file}.png` });
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await sleep(100);
  };
  await full('1-redacted');
  await page.evaluate((s) => { document.querySelector(`${s} [data-private-confirm]`).click(); document.querySelector(`${s} [data-private-gate]`).requestSubmit(); }, dossier);
  await sleep(1500);
  await page.screenshot({ path: `${out}/${name}-dossier-2-revealing.png` });
  await page.waitForFunction((s) => document.querySelector(`${s} [data-private]`)?.dataset.state === 'revealed', { timeout: 8000 }, dossier).catch(() => {});
  await sleep(300);
  await full('3-open');
  await context.close();
}
await browser.close();
server.close();
process.exit(0);
