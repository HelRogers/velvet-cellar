// The private half of a dossier, served one file at a time.
//
// A guest's private file (backstory, objectives, relationships, round previews)
// is never part of the built page or of any file the website serves. When a
// guest ticks the confirmation on a dossier, the page asks for that one file
// by its address and this module answers with that one record.
//
// This is NOT access control. Anyone holding the link can tick the box on any
// dossier, exactly as before. The hosts chose a trust-based approach; nothing
// here should ever be described as security.
//
// The same code answers on the live site (netlify/functions/dossier.mjs, with
// the records held in server/dossier-files.mjs) and in local previews and
// tests (tools/serve.mjs, with records read from a separate file, which in the
// automated tests is made-up sample text). See docs/PRIVATE-FILES.md.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Where the page asks for a file: POST /confidential/<slug> */
export const ROUTE = '/confidential/';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The environment variable that holds one guest's file on the live site. */
export const envKey = (slug) => `VC_FILE_${slug.toUpperCase().replace(/-/g, '_')}`;

const paragraphs = (text) =>
  String(text ?? '')
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * Reduce a full private record to exactly what the dossier shows, and nothing else.
 * The fuller occupation is included only where it differs from the public one.
 */
export function project(record) {
  return {
    role: record.occupation && record.occupation !== record.publicRole ? String(record.occupation) : '',
    backstory: paragraphs(record.privateBackstory),
    wants: (record.objectives ?? []).map(String),
    knows: (record.relationships ?? []).map((r) => ({ character: String(r.character), guest: String(r.guest), text: String(r.text) })),
    rounds: (record.roundPreview ?? []).map((r) => ({ round: Number(r.round), title: String(r.title), text: String(r.text) })),
  };
}

/** A projected file is complete when every part the dossier shows is present. */
export const isComplete = (file) =>
  Boolean(file) &&
  Array.isArray(file.backstory) && file.backstory.length > 0 &&
  Array.isArray(file.wants) && file.wants.length > 0 &&
  Array.isArray(file.knows) && file.knows.length > 0 &&
  Array.isArray(file.rounds) && file.rounds.length === 6;

/** One file as a single line of compressed text. Compact, and not readable at a glance; it is not encryption. */
export const pack = (file) => gzipSync(Buffer.from(JSON.stringify(file), 'utf8'), { level: 9 }).toString('base64');
export const unpack = (value) => JSON.parse(gunzipSync(Buffer.from(value, 'base64')).toString('utf8'));

/** Records from a JSON file kept outside the checkout (local previews and tests only). */
export function fileProvider(path) {
  return (slug) => {
    if (!path || !existsSync(path)) return null;
    const record = JSON.parse(readFileSync(path, 'utf8')).guests?.find((g) => g.slug === slug);
    return record ? project(record) : null;
  };
}

/** Records from the packed set kept in server/dossier-files.mjs (the live site): an object of slug to packed file. */
export function packedProvider(files) {
  return (slug) => (Object.hasOwn(files ?? {}, slug) && files[slug] ? unpack(files[slug]) : null);
}

/** Records from environment variables, one per guest (an alternative that keeps them out of Git). `read` returns a variable's value. */
export function envProvider(read) {
  return (slug) => {
    const value = read(envKey(slug));
    return value ? unpack(value) : null;
  };
}

/** Whether a provider holds a complete file for every one of these guests. Reads no more than it must. */
export function suppliesAll(provider, slugs) {
  try {
    return slugs.length > 0 && slugs.every((slug) => isComplete(provider(slug)));
  } catch {
    return false;
  }
}

const headers = {
  'content-type': 'application/json; charset=utf-8',
  // A private file must never be kept by a browser, a proxy or a search engine.
  'cache-control': 'no-store, private, max-age=0',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};
const answer = (status, body) => new Response(JSON.stringify(body), { status, headers });

/**
 * Answer one request for one file. Fails closed: anything unexpected is refused,
 * and a file that has not been supplied is reported as not on file.
 */
export async function respond(request, provider) {
  if (request.method !== 'POST') return answer(405, { error: 'method' });
  const path = new URL(request.url).pathname;
  const slug = path.startsWith(ROUTE) ? decodeURIComponent(path.slice(ROUTE.length)) : '';
  if (!SLUG.test(slug) || slug.length > 60) return answer(404, { error: 'not-on-file' });

  let confirmed = false;
  try {
    confirmed = (await request.json())?.confirmed === true;
  } catch {
    /* no body, or not JSON: treated as unconfirmed */
  }
  if (!confirmed) return answer(400, { error: 'unconfirmed' });

  let file = null;
  try {
    file = provider(slug);
  } catch {
    return answer(503, { error: 'unavailable' });
  }
  if (!isComplete(file)) return answer(404, { error: 'not-on-file' });
  return answer(200, { slug, file });
}
