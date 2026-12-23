# Messages no longer show through the day, the details and the dialogs in Sense Classic

_Requires Chatbox.qs 1.2.1 or later._

## What changed

Some app themes give charts no background of their own. **Sense Classic**, which comes with Qlik Sense, is
one: the white behind its objects is drawn by Qlik Sense. A custom theme is one too when its
`backgroundColor` is `transparent`, or a colour with some transparency such as `rgba(255, 255, 255, 0.1)`.

In such a theme, whatever Chatbox.qs draws on top of the messages was see-through as well, and the messages
showed through it. These now have a solid background:

- **The day at the top of the conversation**, which the messages scroll under. It is the same in the image or
  PDF you get from Qlik Sense's own **Download as...**.
- **The details of a message**, where they open over the conversation.
- **The dialog of Export conversation…**.
- **What the corner says**, such as **Copied 70 messages as text**.

The background is white when the theme's text is dark, and near-black when it is light. In Sense Classic that
is the white already behind the messages. A theme does not tell an extension what lies behind it, so with a
custom theme over another colour, the day is a white or near-black band across the conversation, and so is
the heading of the details.

### Exports

**Export conversation…** puts the messages on the same background:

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
- With Chatbox.qs 1.2.0 the fault was seen in Qlik Sense itself (client-managed, May 2026) with Sense Classic:
  the day and the details. The dialog, the corner and the exports were seen in a test page only. So was
  everything about custom themes and light text.
- **Before publishing**, look at Sense Classic with the released version. When this was written, the repair had
  been seen in the test page only. In Qlik Sense, its white had been put behind the days by hand, where it
  covered the messages and blended in.
