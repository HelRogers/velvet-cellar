# Private files: how they are kept out of the site and the repository

From the release of 16 December 2026 each dossier has a private file: the character's
private backstory, what they want, who they know, and a short preview of each of the six
rounds. The printed pocket booklets are handed out at the door and are never published.

## The rule

The private files are **not** in this repository, **not** in the built page, and **not**
in any script or data file the site serves. The repository is public, so anything
committed here can be read by anyone.

`src/content/guests.json` holds public information only (name, character, public role,
Public Story, portrait). Earlier versions of that file in the Git history do contain the
previous, shorter private backstories. That history has been left as it is.

## How a guest reads their file

1. A dossier opens with its private part shown as blank redaction bars. The bars are a
   drawing; they stand for nothing and are the same whoever the guest is.
2. The guest ticks the hosts' confirmation and presses the button.
3. Only then does the page ask for that one guest's file: `POST /confidential/<slug>`.
4. The answer holds that one file. It is marked so that no browser, proxy or search
   engine keeps it. The page lays it out under the bars and lifts them.
5. Resealing, leaving the dossier, opening another dossier or refreshing the page throws
   the file away. Opening it again fetches it again.

The code that answers the request is `server/dossier-core.mjs`. On the live site it runs
as the Netlify function `netlify/functions/dossier.mjs`. In local previews and tests the
same code runs inside `tools/serve.mjs`.

## This is not access control

Anyone who has the site's address can tick the box on any dossier and read it. That was
equally true of the redaction used before. The hosts chose a trust-based approach for a
party of friends. Never describe the tick box, the redaction or the unlisted address as
security, protection or a password.

What the arrangement does achieve:

- the files are not in the public repository;
- they cannot be found by reading the page source or a script;
- they cannot be fetched in bulk: there is no address that returns more than one file;
- if the files are missing, the site fails closed (see below).

## Where the files live

| Where | How |
| --- | --- |
| Local preview and tests | One JSON file kept **outside** the checkout, named in `VELVET_PRIVATE_FILE`. `npm run check` never uses it: the automated tests use made-up sample files (`tools/sample-files.mjs`). |
| Live site (proposed, needs the hosts' approval) | One Netlify environment variable per guest, `VC_FILE_<SLUG>`, set on the project outside Git. `tools/pack-private.mjs` prepares the values. They are visible to whoever can sign in to the Netlify account, and to nobody through the repository. No cost. |

To check the real files against what the site shows (local only, prints no private text):

```sh
VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/private-verify.mjs
```

## Failing closed

The dossiers are "ready" only when **both** are true:

- `dossiers.launched` is `true` in `src/content/site.json`, and
- every guest's file is supplied (checked at build time; only its presence is checked).

If either is missing, the build leaves out the confirmation gate, the "Dossier ready"
labels, the correction to the invitation and the staged noticeboard telegram, and each
dossier says its file is still being prepared. If a file goes missing after launch, the
request is refused and the dossier says the file has not reached the archive.

## Never add

- A combined file of everyone's private information, anywhere the site can serve it.
- Booklet PDFs, clues, evidence, scripts, the narration or the solution.
- Real private text in tests, screenshots, logs or documentation. Use the sample files.
