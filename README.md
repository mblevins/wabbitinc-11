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
- Create a matching content/genealogy/scanned directory and copy content/genealogy/scanned/example.md into it as index.md. The example explains each field.
- Run *process_scan.sh -t scan{date}{seq-num}* (remove the -t if it shouldn't be transcribed). The page picks up the images and transcription by itself.

## Genealogy

Everything is in content/genealogy. Each folder has an example.md that explains its fields. The examples are drafts, so they only show up when testing locally.

| Folder | What's in it | Template |
|---|---|---|
| persons | One file per person | _includes/layouts/person.njk |
| scanned | Family papers | _includes/layouts/scanned.njk |
| public-source | One file per census page or other public record | _includes/layouts/public-source.njk |

Shared pieces of the templates are in _includes/genealogy. archives.yml says who holds the originals of each Ancestry collection.

### When sources disagree

Differences are listed under Discrepancies on the person's page. To remove one, use *disregard* with a reason: in the public-source file if the record is wrong, or on the fact in the person's file if it came from family papers. Both example.md files show how.

### Updating from Ancestry

This is one way: nothing goes back to Ancestry.

- Export the tree from Ancestry (Tree Settings, Export tree) and unzip it into ~/ancestry-scratch
- Run *npm run import-genealogy -- ~/ancestry-scratch/{file}.ged*
- Read the report it prints, check any new files in public-source, then commit

Markdown files are never overwritten. Only _data/ancestry.json is replaced. Run the import again after adding a person with an ancestry_id. It also writes GEDCOM files to ~/ancestry-scratch/genealogy-output.

**Never commit an Ancestry export.** They contain Social Security numbers and living people.

## Production

This is hosted at cloudflare using pages. Check it in and it should build there. If wabbitinc.com isn't updated within a few minutes, check the build status at cloudflare. 

## Some handy links

- [A tutorial](https://www.netlify.com/blog/2020/04/09/lets-learn-eleventy-boost-your-jamstack-skills-with-11ty/)
- [Simple CSS](https://github.com/kevquirk/simple.css/wiki/Getting-Started-With-Simple.css)
- [Eleventy template language](https://www.11ty.dev/docs/languages/nunjucks/)
- [Data Cascade](https://benmyers.dev/blog/eleventy-data-cascade/)ic
- [Great discussion on figure flow](https://jeffbridgforth.com/having-figure-match-width-of-contained-image/)

