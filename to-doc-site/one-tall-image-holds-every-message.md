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
- **Safari has another fault, which this does not repair.** A PNG made there, tall or slide-sized, has its
  bubbles at half their size and away from their names. Seen in the engine of Safari 27.2 (WebKit, on a Mac),
  not in Safari itself. Until it is repaired, the page should say to use PDF or HTML in Safari.
