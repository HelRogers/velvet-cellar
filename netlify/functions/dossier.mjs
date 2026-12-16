// Live-site handler for a guest's private file: POST /confidential/<slug>.
//
// Answers with one guest's file, and only when the request carries the guest's
// confirmation. The records are in server/dossier-files.mjs (packed). If a
// Netlify environment variable VC_FILE_<SLUG> is set it is used instead.
// See server/dossier-core.mjs and docs/PRIVATE-FILES.md.
//
// Trust-based, as the hosts chose: this is not access control.
import { envProvider, packedProvider, respond } from '../../server/dossier-core.mjs';
import files from '../../server/dossier-files.mjs';

const read = (key) => globalThis.Netlify?.env?.get(key) ?? process.env[key];
const fromEnv = envProvider(read);
const fromFiles = packedProvider(files);

export default (request) => respond(request, (slug) => fromEnv(slug) ?? fromFiles(slug));

export const config = { path: '/confidential/:slug', method: 'POST' };
