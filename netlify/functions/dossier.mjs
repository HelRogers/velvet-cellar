// Live-site handler for a guest's private file: POST /confidential/<slug>.
//
// The records are NOT in this repository. Each is held as one Netlify
// environment variable (VC_FILE_<SLUG>), set outside Git. If a variable is
// missing the request is refused, and the site shows that the file is not
// available. See server/dossier-core.mjs and docs/PRIVATE-FILES.md.
//
// Trust-based, as the hosts chose: this is not access control.
import { envProvider, respond } from '../../server/dossier-core.mjs';

const read = (key) => globalThis.Netlify?.env?.get(key) ?? process.env[key];

export default (request) => respond(request, envProvider(read));

export const config = { path: '/confidential/:slug', method: 'POST' };
