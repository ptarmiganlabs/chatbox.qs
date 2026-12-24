<!--
Published in ptarmiganlabs/chatbox.qs-docs#51, into the site's preview branch. Goran approved the pages on
the preview on 2026-12-24. All four version lines, since every release up to 1.2.0 has the fault.
Pages: Troubleshooting, a new entry, "Messages are hard to read in some themes". In v1.2 it is for readers of an
older version; in v1.1, v1.0 and v0.6 it says what happens there, and that 1.2.1 fixes it. In v0.6 it leaves out
the export dialog and the PNG, which came with 1.0.0. Copying and exporting, v1.2 only: "A solid page" and a
1.2.1 gate under "How it looks", and a link there from Transparent background under "PNG".
Differences from the draft: one entry about what a reader sees, themes with light text included, instead of a
list of what changed. Left out: Qlik Sense's own Download as..., colours that are only partly see-through, the
heading of the details, and the details beside the conversation.
Seen in Qlik Sense with the released 1.2.1 on 2026-12-23, where the draft had it from a test page only: a theme
with light text and a transparent background, on sheets of three colours, and the names in an export.
-->

# Messages no longer show through the day, the details and the dialogs in Sense Classic

_Requires Chatbox.qs 1.2.1 or later._

## What changed

Some app themes give charts no background of their own. **Sense Classic**, which comes with Qlik Sense, is
one: the white behind its objects is the sheet. A custom theme is one too when its
`backgroundColor` is `transparent`, or a colour with some transparency such as `rgba(255, 255, 255, 0.1)`.

In such a theme, whatever Chatbox.qs draws on top of the messages was see-through as well, and the messages
showed through it. These now have a solid background:

- **The day at the top of the conversation**, which the messages scroll under. It is the same in the image or
  PDF you get from Qlik Sense's own **Download as...**.
- **The details of a message**, where they open over the conversation.
- **The dialog of Export conversation…**.
- **What the corner says**, such as **Copied 70 messages as text**.

The background is the colour of the sheet, so it does not stand out: white in Sense Classic, or the colour
the sheet has been given in its own settings. When the sheet's colour changes, the background changes with
it.

In two cases it is white instead, or near-black when the theme's text is light:

- **The sheet has a background image.** No single colour matches one.
- **The theme's text would be hard to read on the sheet's colour**, as Sense Classic's dark text is on dark
  blue.

The day is then a band across the conversation, and so is the heading of the details.

### Exports

**Export conversation…** puts the messages on white, or on near-black when the theme's text is light. The
colour of the sheet is not part of the file:

- **A PNG has a background** unless **Transparent background** is ticked. Before, it had none in such a theme,
  ticked or not.
- **A name too pale to read is darkened**, or lightened on near-black, as it already was in other themes.

### Themes with light text

A theme with light text and a see-through background now gets dark bubbles, and borders to match. Before, its
bubbles were light, and the text on them could not be read.

## What it does not change

- **A theme with a solid background looks as it did**, on screen and in exports. Sense Horizon is one.
- **The object itself is still see-through** where the theme says so. What lies behind it shows between the
  messages and behind the bar.
- **The details beside the conversation**, in an object wide enough for them, are see-through too, below their
  heading. No messages lie behind them.
- **A PNG with Transparent background ticked** has no background, as before.

There is no setting for this, and nothing to do after you upgrade.

---

## Notes for the publishing pass — remove before publishing

- Issue [#153](https://github.com/ptarmiganlabs/chatbox.qs/issues/153).
- The version gate assumes this ships in the next patch release; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting. Under **PDF** it says "The page takes the theme's background
  edge to edge", under **PNG** what **Transparent background** does, and under **How it looks** that an export
  takes the theme's colours. A sentence in the last one covers all three.
- The rest is a repair, and may need no more than an entry in Troubleshooting for readers of an older version:
  messages show through the day and the dialogs in Sense Classic, and upgrading to 1.2.1 fixes it.
- Seen in Qlik Sense itself (client-managed, May 2026) with Sense Classic: the fault in Chatbox.qs 1.2.0, and
  the repair in a test build. There the day was right on a white sheet, on light blue, cream, dark blue and
  black ones, and over an image, and the details, the dialog, the corner and a PNG were right on white and on
  light blue.
- Seen in a test page only: everything about custom themes and light text, and the names in an export.
