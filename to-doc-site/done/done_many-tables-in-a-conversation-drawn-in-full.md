<!--
Published in ptarmiganlabs/chatbox.qs-docs#62, in v1.2 only: the other lines do not make tables fit, which took the time.
Goran asked on 2026-12-26 for it to go to production without a stop at the preview (ptarmiganlabs/chatbox.qs-docs#64), so
he had not seen the pages when this was written. His merge of the pull request that files this draft is the approval.
Pages: Using Chatbox.qs, "Long conversations", which now says what the setting does when it is off, with a 1.2.4 note.
Troubleshooting, a new entry, "The sheet does not respond for a while".
Corrected on the way: the half minute was measured with pictures in the tables. Without them it was 17 seconds. The page gives
both.
Checked again for the pages, in Chrome with scrollbars as wide as Qlik Sense's: 200 tables in three conversations keep a test
page busy for 0.03 seconds with 1.2.1, 10 with 1.2.2 and 1.2.3, and 0.1 with 1.2.4.
Left out: that exports were not held up.
-->

# Many tables no longer hold up a conversation that is drawn in full

_Requires Chatbox.qs 1.2.4 or later._

## What changed

This is about objects with **Behaviour → Virtualize long conversations** turned off. They draw every message at once, and
not only the ones near the part on screen.

In 1.2.2 and 1.2.3, tables in messages held up such an object, and the whole sheet with it. The more tables there were,
the longer it took. With 200 messages with tables, in three conversations side by side, the sheet did not respond for
about half a minute. Now it takes less than a second.

**If you have 1.2.2 or 1.2.3**, turn **Virtualize long conversations** on. It is on unless someone has turned it off.

## What it does not change

- **How a conversation looks**, and how its tables are made to fit.
- **Objects with the setting on.** They draw a few messages at a time, and were not held up.
- **Exports.** **Export conversation…** and Qlik Sense's own **Download as...** always draw every message, and were not
  held up either.
- **Very long conversations are still better with the setting on.** The more messages are drawn, the longer it takes.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while trying large pictures in Qlik Sense.
- The version gate assumes that this ships in the first release after 1.2.3; check the open release-please pull request's
  title.
- Proposed page: Usage, under **Long conversations**, in the 1.2 line. A Troubleshooting entry, "The sheet does not respond
  for a while", for 1.2.2 and 1.2.3 only. 1.2.1 and earlier do not fit tables, and were not held up.
- Tried in Qlik Sense Enterprise on Windows May 2026, in Chrome, with the new styles on top of 1.2.3. With 134 messages
  with tables in two conversations, the sheet was busy for 3.2 seconds before and 0.1 after. With 200 in one conversation,
  0.8 and 0.1. Every table had the same size. The half minute was measured there with 1.2.3, with pictures in the tables.
- On a test page, 200 messages with tables and pictures in three conversations took 45 seconds before and less than one
  after.
