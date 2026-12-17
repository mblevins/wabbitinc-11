---
# EXAMPLE PERSON. To add someone, copy this file and name it firstname-surname-birthyear.md
# Then delete what you don't need. Everything goes in this header: text below it isn't shown. Only `name`, `sex` and one fact are really required.

draft: true                     # Keeps this off the live site. Delete this line in your copy.

# ancestry_id: "@I123456789@"   # Links to the same person in the Ancestry export.
                                # After adding one, run the import again.
name: Jane Ann /Example/        # Slashes go around the surname. Use the birth surname.
nickname: Janie
sex: F                          # M or F

# Parents can be the file name of a person here, an Ancestry ID, or just a name.
parents: [John Example, Mary Sample]

also_known_as:
  - name: Jane /Smith/
    type: married               # married, or leave out for any other name
    sources: [example-scan p. 2]

# Sources are the name of a scanned or public-source file, then the page if there is one.
# If two birth, death, burial or marriage facts differ, the page lists them under Discrepancies.
facts:
  - type: birth                 # birth, baptism, residence, event, death or burial
    date: 4 MAR 1850            # Also: 1850, MAR 1850, ABT 1850, BEF 1850, AFT 1850
    place: Springfield, Example County, California, USA
    sources: [example-scan p. 1]
  - type: birth
    date: 4 MAR 1853            # Differs from the date above, so it's listed as a discrepancy
    sources: [example-scan p. 4]
  - type: residence
    date: FROM 1875 TO 1880
    place: Riverton, California, USA
    sources: [example-record]
  - type: event                 # Anything else. Give it a title.
    title: Opened a general store
    date: 1878
    place: Riverton, California, USA
    sources: [example-scan p. 2]
  - type: event
    title: Moved to the coast
    sort: 1890                  # With no date, this only sets where it appears in the table.
    sources: [example-scan p. 3]
  - type: death
    date: 9 NOV 1921
    preferred: true             # Shows this one first when sources disagree.
    sources: [example-scan p. 3]
  - type: death                 # A fact you've decided is wrong. It stays here with your
    date: 9 NOV 1912            # reason, but isn't shown on the page or in the GEDCOM files.
    sources: [example-scan p. 4]
    disregard: The digits look swapped. She is in the 1920 census.

marriages:
  - spouse: Robert Smith        # A file name, an Ancestry ID, or just a name
    date: 12 JUN 1872
    place: Springfield, California, USA
    sources: [example-scan p. 2]

# Adds a warning beside a source that may be about someone else. To disregard just one
# thing a public source says, use `disregard` in that source's own file.
questioned_sources:
  - source: example-record
    reason: The age is a year off.
---
