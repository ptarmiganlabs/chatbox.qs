<!--
Published in ptarmiganlabs/chatbox.qs-docs#52, into the site's preview branch. Goran approved the pages on
the preview on 2026-12-24. The v1.2, v1.1 and v1.0 lines: 0.6 has no such export.
Pages: Troubleshooting, a new entry, "Messages are missing at the end of a PNG", and a line that leads there under
"Messages are missing". Copying and exporting, under "PNG": in v1.1 and v1.0 a warning; in v1.2 that every image
ends with the date, a 1.2.1 gate, and how long a single message can be. Under "PDF" in v1.2, that a message longer
than a page is split.
Corrected: the draft says that slide-sized images had every message. They could lose some too, mostly with
conversations side by side. Checked on 2026-12-24 with the export code of 1.0.0, 1.1.1 and 1.2.0 in Chrome: 3,381
images, 67 of them with a message lost or cut off, and the date on none of those 67. In 1.2.1, 2,489 images from
the same kinds of export had every message and every date.
Added: one very long message is cut off, in 1.2.1 as before, on a slide from about 90 lines and in a tall image
from about 750. The page says 80 for a slide, where the date below it still has its room.
Left out: how close the date came to the bottom of a slide, and that a long conversation can take more slides now.
-->

# One tall image now holds every message

_Requires Chatbox.qs 1.2.1 or later._

## What changed

**Export conversation…** could leave messages out of a **PNG** saved as **One tall image**. The image ended
too early, and what should have come after that was missing: first the date at the bottom, then the last
message, then more of them. An export cut into several images lost some at the end of each one, so messages
could be missing in the middle of the conversation too. Nothing said so.

The longer the image, the more was missing. With 15 messages the last one was usually cut off, and with 30
one was usually missing. In a test with 500 short messages, 31 were missing.

Every message is now in the image, and every image ends with the date.

### Check the images you already have

This affects every version from 1.0.0 to 1.2.0. The bottom of an image tells whether it is complete:

- **It ends with the date**, such as **Exported December 23, 2026**: nothing is missing.
- **It does not**: messages may be missing. Export the conversation again after you upgrade.

Where an export gave several images in a zip, check each of them.

### Slides

**Slide-sized, 16:9** images had every message. But the date could sit too close to the bottom of a slide, or
be cut off there. It now has the same room below it on every slide, so a long conversation can take a few
slides more than before.

## What it does not change

- **PDF and HTML files** always held every message. They look as they did.
- **Qlik Sense's own Download as...** makes its image in another way, and was not affected.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking exports in Qlik Sense for 1.2.0.
- The version gate assumes this ships in the next patch release; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **PNG**. It says "Images are always cut between messages,
  never through one", which is true from 1.2.1.
- "Check the images you already have" is for readers of 1.0, 1.1 and 1.2 alike, so it belongs in the
  Troubleshooting page of each of those lines.
- The numbers come from a test page that runs the export in Chrome and looks for every message in the finished
  images: 1.0.0, 1.1.1 and 1.2.0 all lost messages, at 100%, 125% and 150%. In Qlik Sense itself
  (client-managed, May 2026), a conversation of 500 test messages lost 19 of them in 1.2.0. With the repair, all
  500 are there, and every image ends with the date.
- **Safari had another fault in its PNG images**, repaired separately: `png-images-in-safari.md`. Should that
  repair ship in a later release than this one, the page should say to use PDF or HTML in Safari until then.
