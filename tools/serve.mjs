// A small static server for tests and local previews: serves a built folder for as long as it runs.
// `onPost` lets a test decide how a form post is answered (the real answer comes from Netlify).
// `privateFile` is the path of the private records (kept outside the checkout). When given, the
// server answers requests for a guest's private file exactly as the live site's function does,
// one record at a time. Without it those requests are refused, as on a site with no files supplied.
//
// Run directly for a local preview:
//   VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/serve.mjs dist 4321
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTE, fileProvider, respond } from '../server/dossier-core.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ics': 'text/calendar; charset=utf-8',
  '.txt': 'text/plain',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

export async function startServer(folder, { onPost, privateFile, port = 0, host = '127.0.0.1' } = {}) {
  const dir = resolve(folder);
  const posts = [];
  const dossierRequests = []; // which private files were asked for, and how each request was answered
  let provider = fileProvider(privateFile);
  let delay = 0; // tests can slow the answer down, to check nothing arrives late in the wrong dossier
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith(ROUTE)) {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', async () => {
        const request = new Request(`http://x${url.pathname}`, { method: req.method, headers: { 'content-type': 'application/json' }, body: req.method === 'POST' ? body : undefined });
        if (delay) await new Promise((done) => setTimeout(done, delay));
        const response = await respond(request, provider);
        dossierRequests.push({ path: url.pathname, method: req.method, status: response.status, headers: Object.fromEntries(response.headers) });
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
      });
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        posts.push({ path: url.pathname, body });
        const status = onPost ? onPost({ path: url.pathname, body }) : 404;
        res.writeHead(status).end(status === 200 ? 'ok' : 'refused');
      });
      return;
    }
    let file = join(dir, normalize(decodeURIComponent(url.pathname)));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(dir) || !existsSync(file)) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(port, host, resolve));
  return {
    base: `http://127.0.0.1:${server.address().port}/`,
    posts,
    dossierRequests,
    /** Swap where private files come from (a function of slug), or pass nothing to restore the file. */
    setProvider: (next) => (provider = next ?? fileProvider(privateFile)),
    setDelay: (ms) => (delay = ms),
    close: () => server.close(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2] || 'dist';
  const running = await startServer(folder, { privateFile: process.env.VELVET_PRIVATE_FILE, port: Number(process.argv[3]) || 4321 });
  console.log(`Serving ${folder} at ${running.base} (${process.env.VELVET_PRIVATE_FILE ? 'private files from the local file' : 'no private files'})`);
}
