# In Safari, the scrollbar of a code block no longer covers the text below it

_Requires Chatbox.qs 1.2.5 or later._

## What changed

With **Message body** set to **Markdown**, a line of code that is too long for its message has a scrollbar of its own. In
Safari, that scrollbar could cover what is below the code: half a line of text, or the time and the **Details** link. And
when the object became wide enough for the code, a gap could stay where the scrollbar had been.

The scrollbar now has its own place below the code, and leaves no gap.

## What it does not change

- **Chrome**, which never had this.
- **Exports.** They have no scrollbars: a line of code that is too long goes on in the next line.
- **Tables**, which are made to fit their message and have no scrollbar.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking tables in Safari's engine for 1.2.3.
- The version gate assumes that this ships in the first release after 1.2.4; check the open release-please pull request's
  title.
- Proposed page: Troubleshooting, "In Safari, a scrollbar covers the text below a code block", in every version line, with
  the release that fixes it. Versions 0.6.5, 1.0.0, 1.1.1, 1.2.2, 1.2.3 and 1.2.4 have the fault.
- Checked with a test page that draws the real object in Safari's engine on a Mac, not in the Safari app, and not in
  Qlik Sense in Safari. With scrollbars of 14 px, as Qlik Sense has them: the bar covered 12 px of the time, or 9 px of
  the next line of text. It is now 2 and 5 px away from them, as below code without a scrollbar. The same holds after the
  object became wider or narrower, and with another text in the same place.
- In Chrome, with scrollbars that take up room, 500 messages with code look the same to the pixel as before.
- Not tried: Firefox, and Safari on an iPhone or iPad.
