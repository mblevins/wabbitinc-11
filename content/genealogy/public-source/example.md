---
# EXAMPLE PUBLIC SOURCE: one file for each census page, register entry and so on.
# The import drafts these from Ancestry and never changes a file that already exists,
# so it's safe to edit them. To add one yourself, copy this file.

draft: true                     # Keeps this off the live site. Delete this line in your copy.
id: example-record              # Delete this too. The file name is used instead.

title: 1880 Census, Riverton, California
collection: "6742"              # Its entry in archives.yml, which supplies the archive's name
record_date: 1880               # A year or a full date, such as "13 May 1882"
place: Riverton, Example County, California
# url: https://example.org/     # Only for pages anyone can open, not Ancestry

# Where to find it in the archive. Use any labels you like.
citation:
  roll: 12
  page: 34
  enumeration_district: 56

# What the record says about each person, even when it's wrong. Use any labels you like:
# name_in_record, born, birthplace, residence, occupation, father...
people:
  - person: example             # The file name in persons/
    name_in_record: Jane Smith
    born: about 1851
    birthplace: Nevada
    occupation: Storekeeper
    # To disregard something the record got wrong, leave it above as recorded and say why here.
    # It stays on this page with your reason, but isn't listed as a discrepancy on the person's
    # page. If Ancestry misread a correct record, fix the value above instead and use `note`.
    disregard:
      birthplace: Probably recorded wrong at the time. The family letter says California.
    note: She was visiting her sister when the census was taken.
    # ancestry_record: "123"    # Added by the import so it can recognize the record. Leave it alone.
  - name: Robert Smith          # Someone without a file
    born: about 1848
---
Your own notes about the record go here.
