<!--
Published in ptarmiganlabs/chatbox.qs-docs#72, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Pages: Troubleshooting, in all four lines: a new entry, "Messages are in an order that no setting explains". Using Chatbox.qs, v1.2
only, "Days": a sentence on clearing the field, and a 1.2.8 box.
Left out on the pages: a sort set through an API, and Message order, since nothing changes there.
-->

# Clearing the timestamp puts the messages back in Message ID order

_Requires Chatbox.qs 1.2.8 or later._

## What changed

**Timestamp (numeric)**, under **Message metadata**, puts the messages in time order. Without it they follow the Message ID, lowest
first.

Clearing the field did not bring that order back. The messages kept the order of the timestamp that was gone, and nothing in the
property panel showed why. Now they follow the Message ID as soon as the field is cleared.

**If you cleared the field in an earlier version**, open the sheet for editing once with 1.2.8 or later. The object then goes back to
the Message ID's order, and that is saved with it. Until then its readers see the old order.

## What it does not change

- **A conversation with a timestamp.** It is in time order, and messages that share a time follow the Message ID.
- **A sort set outside the property panel**, through an API for example, on an object whose timestamp field was never filled in. It is
  left as it is.
- **Message order.** **Oldest first** and **Newest first** still decide which end is at the top. Without a timestamp, the lowest
  Message ID counts as the oldest.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89), its point on the sort that stays behind.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Pages: `usage`, where "The time order needs **Timestamp (numeric)**" says what is saved and when, and an entry in `troubleshooting`:
  the messages are in an order that no setting explains. The fault is in every version since 0.5.1, so the entry is worth having on
  the pages for older lines as well, with the way out: update, and open the sheet for editing.
- Seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.6. The repair was tried there on 26 December 2026, with test builds: the
  field cleared and typed again in the property panel, and a sheet that an earlier version had left behind opened for editing.
