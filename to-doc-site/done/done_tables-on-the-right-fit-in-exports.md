<!--
Published in ptarmiganlabs/chatbox.qs-docs#61, in v1.2 only: no other line has a version with this fault.
Goran asked on 2026-12-26 for it to go to production without a stop at the preview (ptarmiganlabs/chatbox.qs-docs#64), so
he had not seen the pages when this was written. His merge of the pull request that files this draft is the approval.
Pages: Troubleshooting, a new entry, "A table in an export covers the conversation beside it". Copying and exporting, "How it
looks", in the 1.2.3 note.
Corrected on the way: Copying and exporting said that a table in an export looks as in the object from 1.2.2 on. For messages
on the right that is true from 1.2.3 on.
Checked again for the pages, in Chrome: with three conversations, a table with five columns on the right is 454 to 509 pixels
wide in exports of 1.2.2, over the conversation beside it, and 184 in those of 1.2.3 and 1.2.4. It fits on a sheet and in a
snapshot with 1.2.2 too.
Left out: that the message is also wider than it should be when one conversation is exported.
-->

# Tables in messages on the right fit in exports

_Requires Chatbox.qs 1.2.3 or later._

## What changed

This is about files made with **Export conversation…** in 1.2.2, with **Layout** set to **Two-sided**. A table that is too
wide for its message is made to fit, with its words and numbers whole. That worked for messages on the left. A message on
the right became as wide as its table instead:

- **With one conversation**, the message was wider than it should be.
- **With conversations side by side**, it covered the conversation to its left. In the first conversation, the first
  columns of the table were cut off at the edge of the page.

It was the same in PDF, PNG and HTML files. These tables now fit their message, on both sides.

**Export again** if you have files made with 1.2.2 that have a table in a message on the right.

## What it does not change

- **The sheet**, and Qlik Sense's own **Download as...**. Tables fit there on both sides, also in 1.2.2.
- **Files made with 1.2.1 or earlier.** Tables fit their message there, but words and numbers in them can be split.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while making large pictures in tables fit.
- The version gate assumes that this ships in the first release after 1.2.2; check the open release-please pull request's
  title.
- Proposed page: a Troubleshooting entry in the 1.2 line, "A table in an export covers the conversation beside it", for
  1.2.2 only.
- **Correct the 1.2 page Copying and exporting in the same pass.** It says that from 1.2.2 on a table in an export looks as
  it does in the object. For messages on the right that is true from 1.2.3 on.
- Checked with a test page that makes real exports, in Chrome and in Safari's engine: a table with five columns on both
  sides, in one conversation and in three, as PDF, HTML, one tall image and slides. In Chrome also with 1.2.1.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome, with 200 messages that have tables made at random, half
  of them on the right. In an HTML file with three conversations, 83 of the 100 tables on the right were too wide before,
  and 51 covered the conversation beside them, by up to 421 pixels. None does now, in any format.
