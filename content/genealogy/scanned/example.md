---
# EXAMPLE SCAN. To add one:
#   1. Put the pictures in scans/scan{date}{number}, for example scans/scan26121701
#   2. Copy this file to content/genealogy/scanned/scan26121701/index.md
#   3. Run: ./process_scan.sh -t scan26121701   (leave out -t to skip the transcription)
# The transcription and pictures are then added to the page by themselves.

draft: true                     # Keeps this off the live site. Delete this line in your copy.
id: example-scan                # Delete this too. The folder name is used instead.

title: Letter from Jane Example
date: 2026-12-17                # When it was scanned
author: Jane Example            # Who wrote or made it, if known

# Optional. People who cite this scan are listed on its page anyway, so this is
# only for others, or to say something about them.
# To keep the transcription or pictures off the page, for example while waiting for
# permission from whoever holds the copyright. The files are kept, so it's easy to undo.
# hide_transcription: true
# hide_images: true

people:
  - person: example             # The file name in persons/
    note: Wrote this letter
  - name: Robert Smith          # Someone without a file
---

Say what this is, where it came from and anything worth knowing about it.
