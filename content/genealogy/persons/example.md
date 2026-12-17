---
# EXAMPLE PERSON. To add someone, copy this file and name it firstname-surname-birthyear.md
# Then delete what you don't need. Only `name`, `sex` and one fact are really required.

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
# If two facts have the same type but different dates, the page shows both.
facts:
  - type: birth                 # birth, baptism, residence, event, death or burial
    date: 4 MAR 1850            # Also: 1850, MAR 1850, ABT 1850, BEF 1850, AFT 1850
    place: Springfield, Example County, California, USA
    sources: [example-scan p. 1]
  - type: birth
    date: ABT 1851
    sources: [example-record]
  - type: residence
    date: FROM 1875 TO 1880
    place: Riverton, California, USA
    sources: [example-record]
  - type: event                 # Anything else. Give it a title.
    title: Opened a general store
    date: 1878
    place: Riverton, California, USA
    note: The building is still standing.
    sources: [example-scan p. 2]
  - type: event
    title: Moved to the coast
    sort: 1890                  # With no date, this only sets where it appears in the table.
    sources: [example-scan p. 3]
  - type: death
    date: 9 NOV 1921
    preferred: true             # Shows this one first when sources disagree.
    sources: [example-scan p. 3]

marriages:
  - spouse: Robert Smith        # A file name, an Ancestry ID, or just a name
    date: 12 JUN 1872
    place: Springfield, California, USA
    sources: [example-scan p. 2]

# Adds a warning beside a source that may be about someone else.
questioned_sources:
  - source: example-record
    reason: The age is a year off.

# ancestry_notes: false         # Hides this person's notes from the Ancestry tree.
---
Write the story here, in ordinary Markdown. Put the source in square brackets after an @, and it becomes a numbered link [@example-scan p. 1].

Jane ran a general store in Riverton for twelve years [@example-scan p. 2]. The census lists her there in 1880 [@example-record].
