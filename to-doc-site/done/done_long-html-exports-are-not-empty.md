<!--
Published in ptarmiganlabs/chatbox.qs-docs#60, into the site's preview branch. Goran approved the pages on the preview on
2026-12-26. Three lines: v1.2, v1.1 and v1.0. There was no Export conversation... in v0.6.
Pages, in v1.2: Copying and exporting, "HTML", which now says what large avatars do to the size of a file, how much a file
holds and what happens when there is no room for more, with a 1.2.3 gate, and "What the corner says", with the new reason.
Troubleshooting, in all three lines: a new entry, "An HTML export is empty".
Corrected on the way, in all three lines: the entry "Messages are missing at the end of a PNG" no longer says that HTML files
hold every message, whatever their size.
Checked again for the pages, in Chrome: 5,000 messages with avatars of 140 kB make an empty page with 1.0.0, 1.1.1 and 1.2.2,
and one with all of them, with initials, with 1.2.3. With 1,000 messages the file has 125 MB.
Left out: how many characters Chrome writes at most, and anything about Safari, whose own limit was not looked for.
-->

# HTML files of long conversations are no longer empty

_Requires Chatbox.qs 1.2.3 or later._

## What changed

An **HTML** file made with **Export conversation…** could be an empty page, although the corner of the object said that
it held everything, for example **Saved 5,000 messages as HTML**. It happened with long conversations and large avatars.
The file holds the avatar once for every message that shows it, and Chrome and Edge write no page longer than about 537
million characters. With avatars of 140 KB, that is about 2,900 avatars.

Such a file now has every message. It holds up to 400 MB of pictures: first those in the messages, and then the avatars.
A person whose avatar there is no room for is shown with their initials.

If the text of the conversation alone is too long for a file, nothing is saved, and the corner says so:

> The export did not work: the conversation is too long for one file

### How to keep the file small

- **Use small avatars.** An avatar is 30 pixels wide in an export and 26 on the sheet, so a picture of 120 by 120 pixels
  is sharp in both. That is a few kilobytes instead of a hundred or more, for every message that shows it.
- **Export part of the conversation.** Make a selection first, or scroll to where it should start and choose **From the
  first one on screen**.

## What it does not change

- **PNG and PDF exports** had every message, and still do.
- **HTML files of shorter conversations** are as they were.
- **A conversation with more messages than Maximum messages.** An export holds the messages that the object has, as before.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while measuring how large HTML files get with pictures in them.
- The version gate assumes that this ships in the first release after 1.2.2; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **HTML**, in the 1.2 line, and the message among those that the
  corner shows. A Troubleshooting entry, "An HTML export is empty", fits 1.0, 1.1 and 1.2: every version with exports has
  this fault. Before 1.2.3, smaller avatars or a smaller selection help, and so do PDF and PNG.
- **Correct the Troubleshooting pages in the same pass.** Those of 1.0 and 1.1 say "export as PDF or HTML, which hold
  every message", and the one of 1.2 says "PDF and HTML files always held everything". An HTML file did not when it was
  this long.
- Checked with a test page that makes real exports in Chrome: 5,000 messages with an avatar of 140 KB make an empty page
  with 1.2.2, and one with all 5,000 now. A file of 398 MB was made in 1.5 seconds and opened in 1.3. Safari's engine
  wrote a file of 376 MB with 1.2.2 as well; where its own limit is was not looked for.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome, with avatars of 100 KB and more from a content
  library. 12,000 messages made a file of 7 MB with all of them in it, and initials. With 1,000 messages the avatars had
  room, in a file of 91 MB.
