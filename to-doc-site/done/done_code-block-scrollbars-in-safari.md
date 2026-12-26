<!--
Published in ptarmiganlabs/chatbox.qs-docs#65, in all four lines: v1.2, v1.1, v1.0 and v0.6. Every release from 0.6.0 to 1.2.4
has the fault.
Goran asked on 2026-12-26 for it to go to production without a stop at the preview (ptarmiganlabs/chatbox.qs-docs#66), so
he had not seen the pages when this was written. His merge of the pull request that files this draft is the approval.
Pages: Troubleshooting, in all four lines: a new entry, "In Safari, a scrollbar covers the text below a code block". The older
lines also say what to do until the upgrade: make the object wider, or use Chrome. No other page mentions code blocks.
Checked again for the pages: 0.6.0, 0.6.5, 1.0.0, 1.1.1, 1.2.0 and 1.2.4 have the style that causes it.
Left out: what is said below about exports and tables, which never had the fault.
Not tried: the Safari app itself, Qlik Sense in Safari, and an iPhone or iPad. The v1.2 page says that iPads and iPhones are
untested.
-->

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
