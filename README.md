# The Velvet Cellar

Private event website for Carys & Thomas' joint 21st birthday and 1920s murder mystery
(Friday 18th December 2026). One codebase, one permanent address, released in stages.

The approved specification is kept in `docs/specification/`. Read it before changing anything.

## Status

Live at `https://the-velvet-cellar.netlify.app` since 24 November 2026. Netlify builds the
`main` branch automatically.

| Release | Scope | State |
| --- | --- | --- |
| One | Invitation, particulars, RSVP, register, mood boards, radio, noticeboard, questions | Live since 24 Nov 2026 |
| Dossier release | 24 players, expanded online dossiers, simplified instructions, new questions and notices, RSVP closed. Printed pocket booklets are handed out on the night instead of being published. | Approved and released 16 Dec 2026 (0.7.0). See `docs/PRIVATE-FILES.md`. |
| On the night | Voting (The Final Verdict) | Built and sealed. Opened only on the hosts' instruction. |
| Afterwards | Photo gallery (A Night to Remember) | Built and sealed. |

## Absolute rules

1. **No spoilers.** The murder mystery kit, its solution, the final narration and private
   character material never enter this repository, the hosting storage or any preview.
   Each guest's private dossier file is the one exception, by the hosts' decision: it is kept
   packed in `server/dossier-files.mjs` and is never part of the website's own files
   (`docs/PRIVATE-FILES.md`). Printed booklets are handed out on the night and are never published.
2. **Nothing invented.** Guest names, character text, mood board images, links and party
   arrangements come only from the host.
3. **Nothing published or paid for without the host's explicit approval.**
4. **Approved work is preserved** unless the host asks for a change.

## Working on it

```sh
npm install
npm run dev            # local development server
npm run build          # static site in dist/
npm run check          # build every state of the site and run every test (sample private files only)
npm run shots          # spoiler-free review screenshots (shots/review), after a build
npm run serve          # serve dist/ locally; set VELVET_PRIVATE_FILE to read real private files
npm run preview:pack   # package dist/ as a private review copy in preview/
npm run deploy:pack    # package dist/ as a ZIP to upload to Netlify by hand
node tools/preview.test.mjs   # check that review copy
```

The tests use the Chrome already installed on the machine (`/usr/bin/google-chrome`).

## Branches and publishing

- `main` is the live site. Netlify rebuilds it on every push. Nothing is merged into
  `main` without the hosts' explicit approval.
- `develop` is where work happens. It is previewed locally and in a private review copy.
- Restore points for each approved checkpoint are kept as `restore/…` branches.
- The repository is public. Never commit the murder mystery kit, booklets, clues, the
  narration, the solution or the hosts' full private records.

## Where things live

| What | Where |
| --- | --- |
| How to update any content | `docs/CONTENT.md` |
| Event details, links and section switches | `src/content/site.json` |
| Guests, questions, notices, mood boards | `src/content/*.json` |
| Original invitation artwork (used as supplied, never redrawn) | `src/assets/invitation/` |
| Colours, type, spacing, motion | `src/styles/tokens.css` (described in `DESIGN.md`) |
| The sealed invitation | `src/components/Threshold.astro`, `src/styles/threshold.css`, `src/scripts/invitation.ts` |
| Homepage sections | `src/components/*.astro`, `src/styles/sections-*.css`, `src/scripts/site.ts` |
| Access gate (parked, not deployed) | `parked/access-gate/` |
| How the site is deployed | `docs/DEPLOYING.md` |
| Material textures and how they are made | `src/assets/textures/`, `tools/make_textures.py` |
| Private files: how they are kept out of the site and the repository | `docs/PRIVATE-FILES.md`, `server/dossier-core.mjs`, `netlify/functions/dossier.mjs` |
| Tests | `tools/check.mjs` runs them all: `core.test.mjs`, `interactions.mjs`, `site.test.mjs`, `states.test.mjs`. `preview.test.mjs` checks the review copy. |
| Architecture, hosting and security | `docs/ARCHITECTURE.md` |

To replace the invitation artwork, save the new files over
`src/assets/invitation/invitation-front.png` and `invitation-back.png` (same names) and
update the alt text in `src/content/site.json` if the wording changed.
