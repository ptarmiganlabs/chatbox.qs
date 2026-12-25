<!--
Published in ptarmiganlabs/chatbox.qs-docs#55, into the site's preview branch. Goran approved the pages on
the preview on 2026-12-25. The v1.2, v1.1 and v1.0 lines: 0.6 has no such export.
Pages: Copying and exporting, under "PNG": in v1.2 that a message too long for one image continues on the next,
the table of lengths on slides, and a 1.2.2 gate; in v1.1 and v1.0 a third fault in the warning. Troubleshooting,
"Messages are missing at the end of a PNG", in all three: a very long message lost its end, and an upgrade to 1.2.2
puts both causes right.
Worded differently: the sender's picture is an avatar there, as on the rest of the site.
Added: the first slide has less room when it has the title block.
Left out: that a slide shrinks to half the usual size at the least, that a conversation with long messages can take
more slides than it did, and that conversations side by side have more lines for the same text.
-->

# A very long message continues on the next image

_Requires Chatbox.qs 1.2.2 or later._

## What changed

**Export conversation…** cut off a very long message in a **PNG**. The end of the message was missing, and so was
the date at the bottom of the image. Nothing said so. It happened to a message of more than about 80 lines on a
**Slide-sized, 16:9** image, and to one of more than about 750 lines in **One tall image**.

Such a message now continues on the next image, and on as many more as it needs. It is cut between two of its
lines, never through one. The sender's name and picture are only where the message starts, and the time is only
where it ends, as in a PDF.

### Long messages on slides

A slide still shrinks to hold a long message whole, but now to half the usual size at the least. A message that
would need smaller text continues on the next slide instead, at the usual size. Before, one of 60 lines was on a
single slide at a third of the usual size, too small to read.

| Length of the message | On slides                                                        |
| --------------------- | ---------------------------------------------------------------- |
| Up to about 15 lines  | On one slide, at the usual size                                  |
| Up to about 35 lines  | On one slide, with smaller text                                  |
| Longer                | At the usual size, continued on as many slides as the text needs |

So a conversation with long messages can take more slides than it did.

The heading of a day now always stays with the first message of that day. When that was a long one, the heading
could end up alone on an image.

### Check the images you already have

This affects every version from 1.0.0 to 1.2.1. An image that ends with the date, such as **Exported December 23,
2026**, is complete. If one does not, export the conversation again after you upgrade.

## What it does not change

- **Messages that fit an image** are still never split between two.
- **PDF and HTML files** always held all of a long message. They look as they did.
- **Qlik Sense's own Download as...** makes its image in another way, and is not affected.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking the pages about PNG images for 1.2.1.
- The version gate assumes this ships in the next patch release; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **PNG**, in the 1.2 line. Two passages there are only true up
  to 1.2.1: "Images are always cut between messages, never through one", with "a single message taller than a slide
  shrinks to fit it" after it, and the warning "A very long message is cut off".
- "Check the images you already have" fits the Troubleshooting entry "Messages are missing at the end of a PNG" of
  1.0, 1.1 and 1.2. In 1.2 it ends by saying that a new export can still end without the date, when a message is
  too long for an image. That is only true up to 1.2.1.
- The numbers of lines are for one conversation, in the usual text size. With conversations side by side each one is
  narrower, so the same text has more lines.
- Checked with a test page that runs the export in Chrome and in Safari's engine, and compares every image with the
  same message drawn in one piece: running text, a log, Markdown with tables and code, one word without a space,
  empty lines and several scripts, in Chrome at 100% to 200%.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome: a message of 120 lines as slides, one of 900 lines
  as slides and as one tall image, one with a list, a code block and a table, and a long message in one of four
  conversations side by side. Every line was there once, and every image ended with the date. In 1.2.1 the same
  messages lost between 74 and 502 lines.
