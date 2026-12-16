# Private files: where they are kept and how a guest reads theirs

From the release of 16 December 2026 each dossier has a private file: the character's
private backstory, what they want, who they know, and a short preview of each of the six
rounds. The printed pocket booklets are handed out at the door and are never published.

## The hosts' decision (16 December 2026)

The private files are kept **in this repository**, in `server/dossier-files.mjs`, in packed
form (compressed, so not readable at a glance). The repository is public. The hosts were
told that anyone who finds the repository and goes looking could unpack and read them, and
decided that is acceptable, on one condition: **nothing on the website itself may reveal a
private file except through the tick box on that guest's own dossier.**

Packing is not encryption. Never describe the packed files, the tick box, the redaction or
the unlisted address as security, protection or a password.

Earlier versions of `src/content/guests.json` in the Git history also contain the previous,
shorter private backstories. That history has been left as it is.

## What the website does and does not hold

- `src/content/guests.json` holds public information only (name, character, public role,
  Public Story, portrait).
- The built website (`dist/`) contains **no** private file: not in the page, not in a
  script, not as a data file. The tests check this on every run.
- The private files are bundled only into the one server function, which hands them out one
  at a time. There is no address that returns more than one file.

## How a guest reads their file

1. A dossier opens with its private part shown as blank redaction bars. The bars are a
   drawing; they stand for nothing and are the same whoever the guest is.
2. The guest ticks the hosts' confirmation and presses the button.
3. Only then does the page ask for that one guest's file: `POST /confidential/<slug>`.
4. The answer holds that one file. It is marked so that no browser, proxy or search
   engine keeps it. The page lays it out under the bars and lifts them.
5. Resealing, leaving the dossier, opening another dossier or refreshing the page throws
   the file away. Opening it again fetches it again.

The code that answers is `server/dossier-core.mjs`. On the live site it runs as the Netlify
function `netlify/functions/dossier.mjs`. In local previews and tests the same code runs
inside `tools/serve.mjs`, where the automated tests feed it made-up sample files
(`tools/sample-files.mjs`), never the real ones.

## Changing a private file

The hosts' full private records are **not** in the repository and stay outside it. To
change what the site serves, edit the full records, then:

```sh
VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/pack-private.mjs
VELVET_PRIVATE_FILE=/path/outside/the/repo/guests.json node tools/private-verify.mjs
```

The first rewrites `server/dossier-files.mjs`. The second compares all 24 dossiers, as the
site shows them, with the source, and prints no private text.

## Failing closed

The dossiers are "ready" only when **both** are true:

- `dossiers.launched` is `true` in `src/content/site.json`, and
- a complete file is present for every guest in the register.

If either is missing, the build leaves out the confirmation gate, the "Dossier ready"
labels, the correction to the invitation and the launch telegram, and each dossier says
its file is still being prepared. If the function cannot answer, the dossier stays
redacted and says so.

## Never add

- The private files to anything the website serves directly (`src/`, `public/`, the page).
- Booklets, clues, evidence, scripts, the narration or the solution, anywhere.
- Real private text in tests, screenshots, logs or documentation. Use the sample files.
