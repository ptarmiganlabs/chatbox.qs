<!--
Published in ptarmiganlabs/chatbox.qs-docs#59, into the site's preview branch. Goran approved the pages on the preview on
2026-12-26. All four lines: v1.2, v1.1, v1.0 and v0.6.
Pages, in v1.2: Using Chatbox.qs, "Pictures in a message", which now says how large a picture is shown, with a picture and a
1.2.3 gate, and "Tables in a message", where pictures come first in the list of steps. Troubleshooting, in all four lines: "A
large picture covers the conversation".
Corrected on the way: a picture covered the conversation beside it only when the conversations scroll together. When each
scrolls on its own, the picture was cut at the edge of its lane. Checked with the code of 0.6.5, 1.0.0, 1.1.1, 1.2.1 and 1.2.2.
Left out: the two faults of tables with pictures in files made with Export conversation..., which only 1.2.2 and older have,
and that a picture keeps its link.
The picture was made by the code of 1.2.3 on a test page: invented people and numbers, in the font of Qlik Sense.
-->

# Large pictures fit their message

_Requires Chatbox.qs 1.2.3 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can show pictures. On the sheet, a picture always had
its full size. A photo or a screenshot that was wider than its message stuck out of it: only a part of it could be seen,
the conversation could be scrolled sideways, and with conversations side by side it covered the ones next to it. The
image or PDF that you get from Qlik Sense's own **Download as...** looked the same.

A picture is now as wide as its message at the most, and its height follows. When the object becomes wider, the picture
does too, up to its own size. It is never made larger than it is.

### Pictures in a table

A large picture made its table as wide as itself, and the text beside it as small as it gets, with the numbers split.
Now the picture gives way to the text:

- **Large pictures get narrower first**, before anything is done to the text in the table.
- **Icons, badges and logos keep their size** as long as the table has room for that. In a very narrow table they get
  smaller too, but an icon stays large enough to see.
- **In a table with many columns, in a narrow object, a photo can be as small as an icon.** Put the picture above or
  below the table when it has to be seen in detail.

In files made with **Export conversation…**, large pictures already fitted. Tables with pictures had two other faults
there, and both are gone:

- Beside a long text, an icon became too small to see.
- A word or a number beside a picture could be printed over the next column.

### Tall pictures

Only the width is limited. A screenshot from a phone can therefore be taller than the object. Scroll to see all of it.

## What it does not change

- **Pictures that are narrower than their message** look as they did, also in a table that fits.
- **The picture itself.** It is drawn smaller, not cut, and a link around it still works.
- **Plain text messages.** With **Message body** set to **Plain text**, a picture is shown as it was typed.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while trying pictures in exports in Qlik Sense.
- The version gate assumes that this ships in the first release after 1.2.2; check the open release-please pull request's
  title.
- Proposed page: Usage, under **The body**, in the 1.2 line. The draft on pictures in exports proposes to say there that a
  message can show pictures, with an example, so publish that one first. The part on tables belongs in **Tables in a
  message**, whose list of steps then starts with the pictures.
- A Troubleshooting entry, "A large picture covers the conversation", fits all four lines: this is as old as Markdown
  messages. Before 1.2.3, use a smaller copy of the picture.
- A picture helps here: conversations side by side, with a photo in one of them, in 1.2.2 and now.
- Checked with a test page that draws the real object, in Chrome and in Safari's engine, in objects from 200 to 1,000
  pixels wide: one conversation and three side by side, messages on both sides, pictures in lists, quotes, links and
  tables, and pictures that arrive late. Also with 300 tables made at random, each with one to three columns of pictures,
  in objects 300, 420 and 700 pixels wide. With 1.2.2, 512 of these 900 were too wide for their message. None is now, and
  no text runs out of its cell. In Chrome also at 125%, 150% and 200%. Another 300 tables had icons of 16 to 48 pixels
  beside numbers.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome, with messages on both sides: 35 with photos, logos,
  icons and tables, and 200 with tables made at random. One conversation and three side by side, on the sheet, in every
  format of **Export conversation…** and in Qlik Sense's own **Download as...**. Pictures 1,230 pixels wide are 702 wide in
  a message of 737. With three conversations, 110 of the 200 tables were too wide on the sheet before, and none is now.
