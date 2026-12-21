# Genealogy tools

How the genealogy part of wabbitinc.com is made. Run everything from the top of the repo, not from this directory.

| Folder | What's in it |
|---|---|
| bin | The scripts |
| facts | The possible facts from each scan, with your review marks. Committed |
| staging/scans | The scans being worked on, one folder per scan. Not committed |
| staging/gedcoms | Exports from RootsMagic, and the import files made for it. Not committed |

| Script | What it does |
|---|---|
| bin/process-scan.mjs | Makes a scan's thumbnails and pages, and publishes them |
| bin/facts-to-gedcom.mjs | Makes a GEDCOM to import into RootsMagic from a scan's reviewed facts |
| bin/rootsmagic-import.mjs | Makes the person files from a RootsMagic export |

## How it fits together

RootsMagic 12 is the master record: people, facts and citations are edited there, and the site is made from a GEDCOM exported from it. Nothing on the site goes back to RootsMagic by itself; facts from the family papers go in through an import file (see below).

The pages are in content/genealogy.

| Folder | What's in it | Template |
|---|---|---|
| persons | One file per person, made from the RootsMagic export | _includes/layouts/person.njk |
| scanned | Family papers: one folder per scan | _includes/layouts/scanned.njk |

Shared pieces of the templates are in _includes/genealogy, and the code that fits the files together is _config/genealogy.js. archives.yml says who holds the originals behind some sources, keyed by the source's name in RootsMagic, and that's added to the source lists. A source that isn't in it is still listed.

GEDCOM files go in genealogy/staging/gedcoms/, which isn't committed. **Never commit a GEDCOM.** They can contain Social Security numbers and living people.

## Processing scans

Scans are pushed to a cloudflare bucket. To process a set of scans:

- Scan the pictures with a camera
- Export the pictures to a scan directory, genealogy/staging/scans/scan{date}{seq-num}
- Add a control.yml to the directory if you want anything other than the defaults (see below)
- In Claude Code, ask Claude to process scan{date}{seq-num}, or all the scans

### control.yml

This says how to process one scan. The file can be left out, and so can anything in it:

| Setting | What it does | Default |
|---|---|---|
| title | The page's title | The transcription's title, or the scan's name |
| notes | Anything to add to the page, in Markdown | None |
| transcribe | Whether to transcribe the pictures and pull out facts: yes, no or excerpts | no |
| copyrighted | Whether to show only a summary or excerpts and keep the pictures off cloudflare: yes or no | no |

```
title: Family Tree Quilt
transcribe: no
notes: |
  A family tree by Laury Eva Pursell, won by Virginia Gamlin at a family picnic.
```

It isn't uploaded, but the notes are on the page. Without a transcription, the page has the notes and the pictures.

With `transcribe: excerpts`, Claude picks out passages word for word instead of transcribing everything, and no facts are pulled out. They're kept in index.html itself, between `<!-- excerpts -->` and `<!-- /excerpts -->`, with no Markdown file. To change them, edit that part of index.html in the scan's folder and publish the scan by name. The rest of index.html is made again each time.

### What happens

The genealogy-process-scan skill (in .claude/skills) then takes it all the way through:

1. Makes the thumbnails
2. If control.yml has `transcribe: yes`, reads the pictures and writes transcription.md
3. Writes genealogy/facts/facts-{number}.yml, the possible facts, for review, if it was transcribed. {number} is the scan's name without "scan", such as facts-26082601.yml
4. Makes index.html, one page with the notes, the transcription, every fact whether or not it's marked to include, and the thumbnails together at the bottom
5. Uploads the scan's folder to cloudflare, at https://scans.wabbitinc.com/{scan}/index.html
6. Puts the page on the site, as content/genealogy/scanned/{scan}/index.html. It's the same page, with front matter in place of the header and styles, which the site adds

The rest of steps 1 to 4 write to genealogy/staging/scans/{scan}. Claude does the reading and genealogy/bin/process-scan.mjs does the rest. Both index.html files are made by the script, so, apart from excerpts, make changes in control.yml, transcription.md or the facts file and run *node genealogy/bin/process-scan.mjs publish {scan}* again. *build* instead of *publish* makes the page without uploading it or changing the site.

### Processing all the scans

Leave out the scan's name to go through every folder in staging/scans:

```
node genealogy/bin/process-scan.mjs status
node genealogy/bin/process-scan.mjs publish
```

*status* says what needs doing and changes nothing. *publish* skips a folder if its index.html is newer than its pictures and control.yml, no pictures were added or removed, and it has been published. If one scan can't be done, it says why and carries on with the rest. A scan with `transcribe: yes` has to be transcribed by Claude first.

Changes to transcription.md, summary.md or a facts file don't count, so publish those scans by name. A scan that's named is always done.

### Copyrighted papers

Put `copyrighted: yes` in control.yml for anything written by someone else who hasn't given permission. Then:

- The page has a summary in place of the pictures and transcription. Claude writes it, in summary.md in the scan's folder, for you to check. With `transcribe: excerpts`, it has the excerpts and doesn't need a summary. Without one or the other, the scan isn't published.
- index.html is the only file uploaded. The pictures and thumbnails stay on this computer.
- If the scan has facts, they're listed without their quotes.

Pictures that were uploaded before you set it stay on cloudflare until they're deleted.

### What gets uploaded

**Everything in a scan's folder is uploaded and public, except .md and .yml files,** unless it's copyrighted. The bucket has the same layout as staging/scans, but always upload with *publish*. Copying the whole folder with rclone would ignore `copyrighted` and `hide_images`.

genealogy/staging isn't committed, so transcription.md is only on this computer. The facts files are committed, so your review marks are kept: commit them after you change any. To hold back part of a paper that's private rather than copyrighted, put `hide_transcription: true` or `hide_images: true` in the front matter of transcription.md. Hidden pictures aren't uploaded by *publish*, but any that went up earlier stay there until they're deleted.

Scans up to scan26100301 were made with the older process, and keep their index.md, transcription.md and images.html in the content folder.

## Updating from RootsMagic

- Export a GEDCOM from RootsMagic into genealogy/staging/gedcoms/
- Run *node genealogy/bin/rootsmagic-import.mjs genealogy/staging/gedcoms/{file}.ged*
- Read the report it prints, check the person files, then commit

Person files are replaced every time: make changes in RootsMagic, not in them. Each is matched to its person by `rootsmagic_uid`, so a file keeps its name if the person is renamed. The person's RootsMagic note is shown on the page under the name.

Censuses and other public records are listed under Sources on each person's page, by their name and citation in RootsMagic. They don't have pages of their own.

The import never deletes a person file. If you remove someone from RootsMagic, or start a new database, delete their file yourself.

The import leaves out Social Security numbers, living people (no death or burial, and born less than 100 years ago), and facts with no source in RootsMagic.

## Adding facts from a scan

This takes two steps, so each fact can be reviewed before it goes into RootsMagic.

1. Processing the scan writes genealogy/facts/facts-{number}.yml with the possible facts: each with the page, the exact words, and how it compares with RootsMagic. Every entry starts as `include: no`; change the ones to keep to `include: yes`, and edit any value. If you edit values, publish the scan again so its page matches.
2. Run *node genealogy/bin/facts-to-gedcom.mjs {scan}*. It writes genealogy/staging/gedcoms/{scan}-import.ged with the marked facts, each citing the scan with its page and the words it rests on. The facts file is all it reads.
3. Import that file into RootsMagic, then merge each person who came in a second time into the existing one, and keep one source per scan.
4. Run *node genealogy/bin/facts-to-gedcom.mjs {scan} --imported* to mark those entries `include: imported`, so they're never added again.
5. Export from RootsMagic and update from it as above.

Besides the facts, each facts file has the source's details and the name, sex and RootsMagic ID of everyone it mentions.

The scan's source uses RootsMagic's "Ancestry Record" template, with these fields:

| Facts file | RootsMagic | Example |
|---|---|---|
| author | Author | Gamlin-Foster family paper |
| title | Title | Hand Written Notes Perrin History |
| url | Publish Place | https://scans.wabbitinc.com/scan26082601/index.html |
| publisher | Publisher | Wabbitinc Archives |
| published | Publish Date | left out if not known |

Keep the scan's address in Publish Place. That's how the import from RootsMagic knows to cite the scan, as `scan26082601 p. 10`, and link to its page.

## When sources disagree

If RootsMagic has different dates or places for a birth, baptism, marriage, death or burial, they're listed under Discrepancies on the person's page. To remove one, fix or delete the fact in RootsMagic and import again.
