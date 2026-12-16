# Character records

`src/content/guests.json` holds the public register: 24 players, in the order the hosts
supplied on 16 December 2026. Each record has the guest's name, the character, the public
role, the Public Story in the character's own words, and the portrait file.

Nothing in this file, or in the site, concerns the solution to the mystery. Each guest's
private dossier file is kept separately and packed (see `docs/PRIVATE-FILES.md`).

## The cast

- 24 players. Carys and Tom play too.
- Three earlier files were retired on 16 December 2026 (`maggie-sinclair`, `red-oconnell`,
  `gigi-moreau`). Their old addresses land on the register. Their portraits are kept in
  `src/assets/portraits-retired/` and are not built into the site. Past RSVPs are untouched.
- Liv Evans (previously listed as Olivia E) has one record, `red-ohara`.
- Records are matched by `slug`, never by position or nickname.

## Names

Kept exactly as supplied: Cleo “Kitty” Adams, Dr Wilfred “Willy” Hughes and
Freddy “Flash” Brooks. Jenny and Oliver are their display names. The search also answers
to Jen, Olly, Ollie and Olivia E (`aliases` in `guests.json`).

The game's text uses American spellings and its own punctuation. These are kept as
supplied; the rest of the site is in British English. Stage directions in a Public Story
(in square brackets) are kept and set apart visually from the speech.

Public Stories mention some people who are not players. That is intentional. They are
left as written and never linked.

## Public roles

`publicRole` is the only occupation `guests.json` holds, and the only one the register,
the public sheet and the portraits ever show. Two are empty and are shown as “Withheld”.
Four others are shorter than the character's full heading. Where a fuller occupation
exists it is part of the private file and is shown, as “Role on file”, only after the
guest confirms the dossier is theirs.

The search looks at names only, never at occupations, so a role cannot be looked up.
