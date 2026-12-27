<!--
Published in ptarmiganlabs/chatbox.qs-docs#76, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Pages, v1.2 only: The data model, "Maximum messages"; Reference, "Messages", where a 1.2.8 box keeps the older texts findable;
Troubleshooting, "Messages are missing"; Using Chatbox.qs, "Message order"; Copying and exporting, "As text".
In the same pull request, and not part of this draft: the site showed Semicolon (;), a choice of Kinds are separated by, with a smiley in
place of its last two characters, in the usage and reference pages of all four lines.
Out of date below: it has been tried in Qlik Sense. On 2026-12-27, in Enterprise on Windows May 2026, 1.2.8 showed "Showing the
newest 5,000 of 12,000 messages. Filter to see the rest." and "Loading 2,000 of 5,000 rows…".
-->

# Numbers in banners have thousands separators

_Requires Chatbox.qs 1.2.8 or later._

## What changed

The bar and the line above the lanes wrote _5,000_, while the banners, the loading text and the details wrote _5000_. Now all of
them write _5,000_.

| Up to 1.2.7                                                                                                                                        | From 1.2.8                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| _Showing the newest 5000 of 9000 messages. Filter to see the rest._                                                                                | _Showing the newest 5,000 of 9,000 messages. Filter to see the rest._                 |
| _Showing 3871 messages from the newest 5000 of 9000 rows. Filter to see the rest._                                                                 | _Showing 3,871 messages from the newest 5,000 of 9,000 rows. Filter to see the rest._ |
| _1200 loaded row(s) were not messages — a table linked to a dimension adds a row for each value that has none — and they count against the limit._ | _1,200 loaded row(s) were not messages — …_                                           |
| _Loading 2000 of 5000 messages…_                                                                                                                   | _Loading 2,000 of 5,000 rows…_                                                        |

**The loading text says _rows_**, which is what it has always counted. A message sent to three people is three rows in the From → To
model.

A conversation copied as text, and an exported one, start with the same words as the banner, so their numbers have separators too.

## What it does not change

- **The words of the banners.** Only the numbers in them are written differently.
- **The separator does not follow the browser's language.** It is a comma for everybody, as in the bar.
- **A conversation copied as JSON.** Its counts are plain numbers.
- **How many rows are read.** **Maximum messages** decides that, as before.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89), its points on numbers and on the loading text.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Places in the pages for 1.2 that quote the old numbers: `data-model` (**Maximum messages**), `reference` (the sentence above
  **Instead of the conversation** that says which texts group their numbers, the loading text there, and **Banners above the
  conversation**), `troubleshooting` (**Messages are missing**), `usage` (**Message order**) and `usage/copying` (**As text**). People
  search for these texts word for word, and the pages for 1.2 serve every 1.2.x: keep the older form findable beside the new one. The
  pages for older lines stay as they are.
- Also grouped, and quoted nowhere: _1,203 recipients_ and _and 1,200 more_ in a message's recipients, _12,000 messages share this
  Message ID_ on a merged message, and _This bubble combines 1,200 messages_ in its details.
- One message left by the limit reads _Showing 1 message from the oldest 3 of 9,000 rows._ It was _1 messages_. A screen reader
  announces a conversation of one as _Conversation, 1 message_.
- Not tried in Qlik Sense yet.
