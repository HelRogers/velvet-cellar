/**
 * What state the site is built in. Worked out once, at build time.
 *
 * The switches live in src/content/site.json. For local previews and tests
 * only, a few environment variables can override them so that every state can
 * be built and checked without editing (or committing) the real settings.
 * On Netlify the overrides are ignored: the live site is built from
 * site.json alone.
 *
 *   VELVET_PRIVATE_FILE   path to a file of private records to check instead (the tests use made-up samples)
 *   VELVET_NO_FILES=1     build as if no private files had been supplied at all
 *   VELVET_LAUNCHED=1     build as if the dossiers had been launched (or =0, as if they had not)
 *   VELVET_RSVP=closed    build with the RSVP book closed (or =open)
 *   VELVET_VOTING_URL=…   build with voting open, pointing at this address
 */
import site from '../content/site.json';
import register from '../content/guests.json';
import { envProvider, fileProvider, packedProvider, suppliesAll } from '../../server/dossier-core.mjs';
import files from '../../server/dossier-files.mjs';

const env = process.env;
const local = env.NETLIFY !== 'true';
const override = (name: string) => (local ? env[name] : undefined);

const slugs = register.guests.map((guest) => guest.slug);

/** Every guest's private file is in place. Only presence is checked: nothing from a file is ever written into the page. */
export const privateFilesSupplied =
  override('VELVET_NO_FILES') !== '1' &&
  (suppliesAll(packedProvider(files), slugs) ||
    suppliesAll(envProvider((key: string) => env[key]), slugs) ||
    (Boolean(override('VELVET_PRIVATE_FILE')) && suppliesAll(fileProvider(override('VELVET_PRIVATE_FILE')), slugs)));

/** The private files are switched on AND supplied. If either is missing the site fails closed. */
const launched = override('VELVET_LAUNCHED') ? override('VELVET_LAUNCHED') === '1' : site.dossiers.launched;
export const dossiersReady = launched && privateFilesSupplied;

/** Guests can still reply. */
export const rsvpOpen = override('VELVET_RSVP') ? override('VELVET_RSVP') !== 'closed' : site.rsvp.open !== false;

/** Voting needs both the switch and a link. The link is not in the page at all until then. */
const votingUrl = override('VELVET_VOTING_URL') || site.voting.formUrl;
export const voting = {
  open: Boolean(votingUrl) && (Boolean(override('VELVET_VOTING_URL')) || site.voting.active),
  formUrl: votingUrl,
};
