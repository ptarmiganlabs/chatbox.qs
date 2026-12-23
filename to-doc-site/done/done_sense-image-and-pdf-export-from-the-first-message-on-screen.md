<!--
Published in ptarmiganlabs/chatbox.qs-docs#50, into the site's preview branch. Goran approved the pages on
the preview on 2026-12-23. The v1.2 line only, apart from one corrected sentence in v1.0 and v1.1.
Pages: Copying and exporting, under "Image and PDF exports": a new section, "Where the picture starts", with a
picture, the list above it, and the paragraph on older story snapshots. "What it does not do" on the same page,
in v1.0 and v1.1 too, where it said that these exports show the part on screen. Using Chatbox.qs, under "Long
conversations". Conversations side by side, under "Everything else, across the lanes".
Differences from the draft: no version gate and no "Before 1.2.0", because 1.2.0 is the first release of the
v1.2 line. "If you have not scrolled" is left out, since it follows from the rest. Added: a link to
Troubleshooting for an export that still starts at the top after an upgrade, and, on two pages, that a picture
holds as many messages as it has room for, where they said that every message is drawn.
-->

# Qlik Sense's own image and PDF export starts at the first message on screen

_Requires Chatbox.qs 1.2.0 or later._

## What changed

When you choose **Download as...** and then **Image** or **PDF** on a Chatbox.qs object, Qlik Sense draws the
object once more, on the server, and gives you a picture of it. Before 1.2.0 that picture always started at
the top of the conversation. Now it starts where you are, at the first message on screen:

- **That message is shown whole**, also when it is partly scrolled out of sight on the sheet.
- **Its day is named above it**, even when the day began further up.
- **If you have scrolled to the very end, the picture shows the end**, with the last message whole at the
  bottom.
- **Close to the end**, when fewer messages are left than the picture has room for, the ones before them fill
  the space above. The picture is not left half empty.
- **If you have not scrolled**, the picture starts at the top, as before.

The picture can have another size than the object: a custom image size, or a PDF with **Fit to page**. It
starts at the same message, and holds as many as that size has room for.

### With conversations side by side

Where conversations scroll freely, each one starts at its own first message on screen. Where they scroll
together, the picture starts at the row at the top.

### Whole sheets and stories

- **Download sheet as PDF** draws every Chatbox.qs object on the sheet from where you are in it.
- **A snapshot for a story** keeps the place you had in the conversation when you took it.

## What it does not change

- **It is still one picture.** A long conversation is cut at the bottom of the frame, and the PDF of an object
  is one page. For all of it, or for everything from the first message on screen, use **Export
  conversation…**.
- **The picture does not say that it starts partway.** An export made with **Export conversation…** does.
- **Snapshots already saved in a story** still start at the top of the conversation. Take the snapshot again
  for one that starts where you are.
- **What the picture leaves out is the same**: highlights, the find box and the bar.
- **Maximum messages** still decides which messages the object holds.

---

## Notes for the publishing pass — remove before publishing

- The version gate assumes this ships in the next minor release; check the open release-please pull request's
  title. The same number is under **What changed**.
- Proposed page: Usage → Copying and exporting, under **Image and PDF exports**, where it replaces "It starts
  at the top of the conversation, not at the message the reader had scrolled to".
- On the same page, **What it does not do** says that Qlik Sense's own exports "are unchanged and still show the
  part on screen". The 1.0 and 1.1 pages say it too, and are wrong: there the exports start at the top. From
  1.2.0 they do show the part on screen, but they are not unchanged.
- `exporting-from-the-first-message-on-screen.md` is about **Export conversation…** and lands on the same page.
- Screenshot to take: an object scrolled partway down, beside the image Qlik Sense makes of it.
- Checked with a build of this change installed in Qlik Sense (client-managed, May 2026): an image at the
  object's size and at a custom one, a PDF with **Fit to page**, and the whole sheet as a PDF, with
  conversations that scroll together and freely, partway down and at the end. No snapshot was put in a story
  there: that a story draws the same record as an export is how Qlik Sense works, not something this check saw.
