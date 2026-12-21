---
name: genealogy-process-scan
description: Process a scanned family paper for the wabbitinc genealogy site from start to finish - thumbnails, transcription by reading the pictures, the facts file, the HTML page, the Cloudflare upload and the page in the Eleventy content. Use when the user has a new scan to add or process, wants all the scans in staging processed, or wants a scan transcribed, its facts pulled out, or its page rebuilt.
---

# Process a scan

Work from the repo root. You do the reading: the transcription and the facts. `genealogy/bin/process-scan.mjs` does the rest.

Everything goes in the scan's folder, `genealogy/staging/scans/{scan}/`, which isn't in git:

| File | Written by | Uploaded |
|---|---|---|
| `*.jpeg` | the user | yes |
| `*-thumb.jpeg`, `index.html` | the script | yes |
| `control.yml` | the user | no |
| `transcription.md` | you, if asked for | no |
| `summary.md` | you, if copyrighted and not `transcribe: excerpts` | no |

The facts go in `genealogy/facts/facts-{number}.yml`, written by you and then reviewed by the user. `{number}` is the scan's name without "scan": `scan26082601` has `facts-26082601.yml`. They're in git, because the user's `include` marks have to last.

The site gets one file, `content/genealogy/scanned/{scan}/index.html`, with the transcription, pictures and facts together. It's the same page with front matter in place of the page header and styles.

Never edit either `index.html`, except for excerpts (below): change `control.yml`, `transcription.md` or the facts file and rebuild. **Anything in the scan folder that isn't .md or .yml is uploaded and public,** so put crops and notes in the scratchpad. RootsMagic is the master record, so never edit person files here.

## Which scans, and how

`node genealogy/bin/process-scan.mjs status` lists every scan and what needs doing. When asked to process everything, do each one that isn't "nothing to do", one at a time, and leave the rest alone. A scan the user names is always done.

Read the scan's `control.yml` first. All of it is optional:

| Setting | Meaning | Default |
|---|---|---|
| `title` | The page's title | the transcription's title, or the scan's name |
| `notes` | Markdown to add to the page, under the introduction | none |
| `transcribe` | `yes`, `no` or `excerpts` | `no` |
| `copyrighted` | `yes` or `no`. If `yes`, the page is a summary (or excerpts) and only `index.html` is uploaded | `no` |

**Unless it says `transcribe: yes`, skip steps 2 and 3:** don't transcribe the pictures or write facts. The page is the notes and the pictures. If the user asks in chat for a scan to be transcribed, set `transcribe: yes` in its `control.yml`, making the file if need be. Don't change anything else in it unless asked.

If a scan needs doing but already has a `transcription.md`, only read the pictures that `status` says changed or were added.

## 1. Thumbnails

`node genealogy/bin/process-scan.mjs thumbs {scan}`

## 2. Transcription (only with `transcribe: yes`)

If `transcription.md` is already there, ask before replacing it.

Read every picture with the Read tool, one page at a time, in file name order. Read the picture itself; don't work from an earlier transcription. Where a name, date or place is hard to read, crop that part into the scratchpad and enlarge it (`sips -c {height} {width} --cropOffset {y} {x} in.jpeg --out crop.jpeg`).

```markdown
---
title: Hand Written Notes Perrin History
date: 2026-08-26
author: only if known
draft: false
---

A few plain sentences: what the paper is, who wrote it, where it came from. Only what's known.

## Page 1 (IMG_4015)

Text of the page.
```

- `date` is when it was scanned: `scan26082601` is 2026-08-26. Ask for the title if the paper doesn't suggest one.
- Page numbers count the pictures from 1, whatever number is written on the page. The facts and RootsMagic cite them.
- List any picture that isn't a page of text under `other_pictures: [IMG_4001]`. It's shown at the bottom of the page, after the thumbnails of the pages.
- Keep the writer's spelling, punctuation and mistakes. Join lines into paragraphs and words split across lines. Put a blank line between paragraphs and after headings within the page, or they run together. Leave out page numbers and show-through from the other side.
- Put your marks in square brackets: `[struck: Horn]`, `[inserted: first]`, `[illegible]`, `[blank]`, `[cut off]`, `[1933? last digit overwritten]`. Never guess silently, least of all at a date.
- Escape anything Markdown would act on, such as `1\.` at the start of a line or `19\_\_`.

## 3. Facts (only with `transcribe: yes`)

Write `genealogy/facts/facts-{number}.yml`. **Never overwrite an existing one:** entries may be marked `yes` or `imported`. Ask, then only add entries at the end, with ids that carry on from the highest.

Compare each fact with the newest RootsMagic export in `genealogy/staging/gedcoms/` (its header says `1 SOUR RootsMagic`; skip `scan*-import.ged`), including facts there with no source. If there's no export, say so and use `content/genealogy/persons/`.

```yaml
# Possible facts from this scan, for review.
#
# include:  no        left out of the GEDCOM (the default)
#           yes       goes into the next temporary GEDCOM
#           imported  already went into RootsMagic; never added again
# Edit any value you like, or add entries of your own (give each a new id).
# Every entry is listed on the scan's page, whatever its include. rootsmagic isn't shown there; note is.
#
# This file is all that's needed to make the GEDCOM: genealogy/bin/facts-to-gedcom.mjs reads nothing else.
#
# source:     becomes the source in RootsMagic, with its "Ancestry Record" template: author, title, url (Publish Place),
#             publisher, and published (Publish Date) if known
# people:     everyone the entries are about who is already in RootsMagic, by any short name. rootsmagic_uid is their _UID in the export
# person:     a name from people, or "new: Given /Surname/" for someone not in RootsMagic
# type:       birth, baptism, death, burial, residence, event (needs a title), marriage (needs a spouse),
#             name (another name for the person), parents (needs father and mother)
# rootsmagic: how this compares with RootsMagic as of the last export ({file}, {its HEAD date}):
#             new, same (including it only adds this scan as another citation), or differs, with what RootsMagic has

scan: scan26082601
source:
  author: Gamlin-Foster family paper    # or the writer's name, if known
  title: {title}
  url: https://scans.wabbitinc.com/scan26082601/index.html
  publisher: Wabbitinc Archives
  note: >
    {One or two sentences on what the paper is and who wrote it.}

people:
  thomas-gamlin-1849:
    name: Thomas /Gamlin/
    sex: M
    rootsmagic_uid: 7EA71B5034FBF111B5953E5790F317023C9A

facts:

  # ---------- Thomas ----------

  - id: f01
    include: no
    person: thomas-gamlin-1849     # or persons: [a, b] for one fact about several people
    type: residence
    date: FROM 1878 TO 1879        # 4 MAR 1850, MAR 1850, 1850, ABT/BEF/AFT 1850, FROM 1878 TO 1879
    place: Oregon, USA             # City, County, State, USA
    page: 10                       # or 8–9
    quote: >
      exact words from transcription.md, with ... where it's shortened
    rootsmagic: new                # or same, "differs: RootsMagic has ...", "related: ..."
    note: anything a reader should weigh
```

- The file has to stand alone. List everyone it names under `people`, including spouses and parents, with `name`, `sex` and `rootsmagic_uid` copied from the export (`rootsmagic_uid` is `_UID`). Use the same short name for someone as the other facts files do. Quote values that contain a colon.
- Every entry starts as `include: no`. Only the user changes that.
- Cover everyone in the paper, unless the user names people to keep to. Leave out facts about anyone who may be living (no known death, born less than 100 years ago) and tell the user who.
- Don't say more than the paper does. A date worked out from an age is `ABT`, with a note saying how. A county or state you added gets a note too.
- `note` is public, so write it for a reader of the page. Put questions for the user in your report instead.
- Also: `sort: {year}` places an undated fact, `sex: M` or `F` for a new person, `name_type` (birth, married or aka) for a name.

## Excerpts (`transcribe: excerpts`)

Skip steps 2 and 3. Read every picture, then choose passages that give a feel for the whole paper, copied word for word, with `...` where something is left out. Ask how much to use if the user hasn't said.

They live in the scan folder's `index.html`, not in a Markdown file. Put them there as HTML between `<!-- excerpts -->` and `<!-- /excerpts -->` (for a new scan, a file with only that in it will do), then build: the script makes the rest of the page around them and keeps them in later builds. Start with a sentence or two on what the paper is, then for each passage an `<h2>`, `<p><em>Page N</em></p>` counting the pictures from 1, and a `<blockquote>`. If there are excerpts already, ask before replacing them.

Point out health details or anyone who may be living before publishing, unless the user chose those passages.

## Copyrighted papers (`copyrighted: yes`)

With `transcribe: excerpts`, the excerpts take the place of the summary. Otherwise write `summary.md` in the scan's folder, or ask before replacing one. Read every picture first. No front matter or title.

- Say what the paper is, who wrote it and when, then what it covers, in your own words and much shorter than the paper. Don't follow its wording. At most one or two short quotes, each under 15 words.
- Leave out health and other private details, and anyone who may be living.
- Show the user the summary and get their OK before publishing.

The script leaves out the pictures, the transcription and the facts' quotes, and uploads only `index.html`. If `transcribe` is also `yes`, do steps 2 and 3 too: the transcription stays on this computer, and a fact's `note` shouldn't quote the paper. Never upload a scan folder any other way than `publish`.

## 4. Build and check

`node genealogy/bin/process-scan.mjs build {scan}`

Fix what it reports. For each "Check" line, compare the quote with the picture. Then check the names, dates and places in the facts file against the pictures once more, and look at `genealogy/staging/scans/{scan}/index.html`.

## 5. Publish

Look at the pictures before publishing, even if they aren't being transcribed. **Stop and ask before publishing** if any of these is so, saying which:
- it was written by someone outside the family and may be in copyright
- it's about people who may be living, or has health or other private details

For copyright, the answer is usually `copyrighted: yes` in `control.yml`. For private papers, it may be `hide_transcription: true` or `hide_images: true` in the front matter of `transcription.md`. The first leaves the text out of both pages. The second leaves the pictures out and doesn't upload them. The facts and their quotes are still shown. Both need a transcription, so a private scan that isn't transcribed can only be held back by not publishing it.

Otherwise go ahead:

`node genealogy/bin/process-scan.mjs publish {scan}`

This uploads the scan folder to Cloudflare, less any .md and .yml files, then writes the site's `index.html`. If it says the site's page was edited by hand, show the user what was changed. Use `--force` only when they agree.

Run `npx @11ty/eleventy --output "$SCRATCH"` with a folder in the scratchpad to see that the site builds. Don't commit unless asked.

## 6. Report

Briefly: the address of the page, how many facts, which differ from RootsMagic, words you couldn't read or weren't sure of, and any questions. Then say what's next: mark entries `include: yes` in the facts file, then run `node genealogy/bin/facts-to-gedcom.mjs {scan}` (genealogy/README.md, "Adding facts from a scan").

If the user edits values in the facts file, publish that scan again by name so the page matches: going through all the scans doesn't look for changed facts. Changing only `include` doesn't alter the page.
