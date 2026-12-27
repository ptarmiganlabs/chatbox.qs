<!--
Published in ptarmiganlabs/chatbox.qs-docs#73, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Pages: Troubleshooting, in all four lines: a new entry, "Messages are missing at the end of the conversation", next to "Messages are
missing".
Left out on the pages: "An export of the whole conversation always had every message". A PNG from before 1.2.2 could lose messages for
reasons of its own.
-->

# Every message shows when the date lines go

_Requires Chatbox.qs 1.2.8 or later._

## What changed

With **Appearance → Date separators** on, a line marks each new day in a conversation. When those lines should have gone, they stayed,
and messages at the end of the conversation were missing instead. A short conversation could lose more than half of its messages. No
banner said so. It happened when:

- **a selection left only messages without a timestamp**, in a conversation where others have one
- an app developer turned **Date separators** off, or cleared **Timestamp (numeric)** under **Message metadata**, on an open sheet

Now the lines go and every message shows. You stay at the message you were reading, and the keyboard stays with its message.

Until the object is updated, load the sheet again. The conversation is then complete.

## What it does not change

- **Which messages have a line above them.** A message without a timestamp still belongs to the day of the one before it.
- **Exports.** An export of the whole conversation always had every message.

---

## Notes for the publishing pass — remove before publishing

- Not in [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89): found while its point on the sort was tried in Qlik
  Sense, and repaired in the same pull request.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Pages: an entry in `troubleshooting` for every line, next to "Messages are missing". The fault is in every version since 0.3.0. The
  sentence that describes **Date separators** in `usage` needs no change.
- As many messages are missing as date lines are still shown. They are always the ones at the end of the list, or of the lane: with
  **Newest first** the oldest.
- Conversations side by side had the same fault, in each lane that scrolls on its own and in lanes that scroll together.
