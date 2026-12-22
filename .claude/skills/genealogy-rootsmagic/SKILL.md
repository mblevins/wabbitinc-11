---
name: genealogy-rootsmagic
description: Move genealogy facts between this repo and RootsMagic, both ways. Use when the user has marked facts in a facts file and wants the GEDCOM to import, says an import into RootsMagic is done, or has a new RootsMagic export to bring into the wabbitinc site.
---

# To and from RootsMagic

Work from the repo root. RootsMagic is the master record: the user edits it, and the site's person files are made from its exports. `genealogy/README.md` explains the setup. To read a scan and write its facts, use the genealogy-process-scan skill.

- **Never commit a GEDCOM,** or put one anywhere but `genealogy/staging/gedcoms/`. They can hold Social Security numbers and living people, so don't quote those either.
- Only the user changes `include` marks and values in `genealogy/facts/`. The one exception is `--imported`, below.
- Never edit `content/genealogy/persons/*.md`. They're replaced on every import, so corrections go in RootsMagic.
- Don't commit unless asked.

## Marked facts: make the import file

1. List the entries marked `include: yes` (id, person, what), for the scan named or for every file in `genealogy/facts/`. If a file has none, say so.
2. Point out before the user imports:
   - the same fact marked in more than one file
   - marked facts that disagree with each other or with RootsMagic (`rootsmagic:` in the entry)
   - a `new:` person who is in more than one file, or shares a name with someone in RootsMagic
3. `node genealogy/bin/facts-to-gedcom.mjs {scan}` writes `genealogy/staging/gedcoms/{scan}-import.ged`. If it reports problems, show them and let the user fix the facts file.
4. Check that each person's `_UID` in the import file is in the newest export. If one isn't, the database has changed: say so before they import.
5. Tell the user what to do in RootsMagic:
   1. Back up the database, or try it on a copy first.
   2. Import the file.
   3. Merge each person who was already there into the existing one, and any `new:` person who came in twice.
   4. Keep one source per scan, with the scan's address in Publish Place.
   5. If a fact was already there, move the new citation onto it and delete the copy.

## The import is done

Only when the user says so: `node genealogy/bin/facts-to-gedcom.mjs {scan} --imported`. It marks the `yes` entries `imported`, so they're never added again. **Run it only if no more entries were marked since the import file was made,** because it marks every `yes`. Then suggest a new export, and committing the facts file.

## A new export: update the site

1. Use the export the user named, or the newest in `genealogy/staging/gedcoms/` with `1 SOUR RootsMagic` in its header, and say which. Skip `scan*-import.ged`.
2. Copy `content/genealogy/persons` to the scratchpad, for comparing.
3. `node genealogy/bin/rootsmagic-import.mjs genealogy/staging/gedcoms/{file}.ged`
4. Compare the person files with the copy. **Files are matched by `rootsmagic_uid` and never deleted.** If someone got a second file, or a file's person isn't in the export, stop and tell the user. Delete a person file only if they agree.
5. Check that the site builds: `npx @11ty/eleventy --output "$SCRATCH"`, with a folder in the scratchpad.
6. Report briefly: who changed and how, who was left out as living, facts left out for having no source, and new discrepancies. Fixes for these are made in RootsMagic.
