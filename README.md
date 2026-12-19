# Wabbit Inc

Wabbitinc as an eleventy site. Shamelessly stolen from https://github.com/11ty/eleventy-base-blog.git 

The css was stolen from https://simplecss.org and then heavily modified

## To test locally

```
npx @11ty/eleventy --serve
```
use npm for package updates, and nvm for node/npm updates


## Photos and Scans

Photos are all at smugmug. See [smug-cli](https://github.com/mblevins/smug-cli) for some tools using smugmug galleries and posts

Scans are pushed to a cloudflare bucket. To process a set of scans:

- Scan the pictures with a camera
- Export the pictures to a scan directory /scans/scan{date}{seq-num}
- Create a matching content/genealogy/scanned/scan{date}{seq-num} directory with an index.md giving its `title`, `date` (when it was scanned) and `author` if known. Any of the existing scans is an example.
- Run *process_scan.sh -t scan{date}{seq-num}* (remove the -t if it shouldn't be transcribed). The page picks up the images and transcription by itself.

## Genealogy

RootsMagic 12 is the master record: people, facts and citations are edited there, and the site is made from a GEDCOM exported from it. Nothing on the site goes back to RootsMagic by itself; facts from the family papers go in through an import file (see below).

Everything is in content/genealogy.

| Folder | What's in it | Template |
|---|---|---|
| persons | One file per person, made from the RootsMagic export | _includes/layouts/person.njk |
| scanned | Family papers: one folder per scan | _includes/layouts/scanned.njk |
| public-source | One file per census page or other public record, made from the RootsMagic export | _includes/layouts/public-source.njk |

Shared pieces of the templates are in _includes/genealogy, and the code that fits the files together is _config/genealogy.js. archives.yml says who holds the originals of each collection, keyed by the source's abbreviation in RootsMagic.

GEDCOM files go in gedcoms/, which isn't committed. **Never commit a GEDCOM.** They can contain Social Security numbers and living people.

### Updating from RootsMagic

- Export a GEDCOM from RootsMagic into gedcoms/
- Run *node tools/genealogy/rootsmagic-import.mjs gedcoms/{file}.ged*
- Read the report it prints, check any new files in public-source and any new collections in archives.yml, then commit

Person files are replaced every time: make changes in RootsMagic, not in them. Each is matched to its person by `rootsmagic_uid`, so a file keeps its name if the person is renamed. The person's RootsMagic note is shown on the page under the name.

Public-source files are only written when they're new, so it's safe to add notes and `disregard`s to them.

The import leaves out Social Security numbers, living people (no death or burial, and born less than 100 years ago), and facts with no source in RootsMagic.

### Adding facts from a scan

This takes two steps, so each fact can be reviewed before it goes into RootsMagic.

1. Write content/genealogy/scanned/{scan}/facts.yml with the possible facts from the transcription: each with the page, the exact words, and how it compares with RootsMagic. The genealogy-scan-facts skill does this. Every entry starts as `include: no`; change the ones to keep to `include: yes`, and edit any value.
2. Run *node tools/genealogy/scan-to-gedcom.mjs {scan}*. It writes gedcoms/{scan}-import.ged with the marked facts, each citing the scan with its page and the words it rests on.
3. Import that file into RootsMagic, then merge each person who came in a second time into the existing one, and keep one source per scan.
4. Run *node tools/genealogy/scan-to-gedcom.mjs {scan} --imported* to mark those entries `include: imported`, so they're never added again.
5. Export from RootsMagic and update from it as above.

The scan's source in RootsMagic has the scan's name (such as scan26082601) as its abbreviation. That's how the import knows to cite the scan, as `scan26082601 p. 10`, rather than make a public-source file.

### When sources disagree

Differences are listed under Discrepancies on the person's page. To remove one that comes from a public record, use *disregard* with a reason in the public-source file, under the person:

```
people:
  - person: thomas-gamlin-1849
    born: abt 1851
    disregard:
      born: Probably recorded wrong at the time.
```

For a fact that's wrong in RootsMagic, fix or delete it there.

## Production

This is hosted at cloudflare using pages. Check it in and it should build there. If wabbitinc.com isn't updated within a few minutes, check the build status at cloudflare. 

## Some handy links

- [A tutorial](https://www.netlify.com/blog/2020/04/09/lets-learn-eleventy-boost-your-jamstack-skills-with-11ty/)
- [Simple CSS](https://github.com/kevquirk/simple.css/wiki/Getting-Started-With-Simple.css)
- [Eleventy template language](https://www.11ty.dev/docs/languages/nunjucks/)
- [Data Cascade](https://benmyers.dev/blog/eleventy-data-cascade/)ic
- [Great discussion on figure flow](https://jeffbridgforth.com/having-figure-match-width-of-contained-image/)

