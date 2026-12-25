<!--
Published in ptarmiganlabs/chatbox.qs-docs#56, into the site's preview branch. Goran approved the pages on
the preview on 2026-12-25. The v1.2, v1.1, v1.0 and v0.6 lines.
Pages, in v1.2: Using Chatbox.qs, a section "Tables in a message" with a picture and a 1.2.2 gate; Copying and
exporting, under "How it looks", that a table in an export looks as in the object, with a gate for what 1.2.0 and
1.2.1 did; Reference, where Message body links to the new section. Troubleshooting, in all four lines: "Words and
numbers in a table are split".
Worded differently: the page has six steps, not seven. Steps 3 to 5 here are two there, since a reader sees the same
thing: the text gets smaller.
Added: the 0.6 line, as the fault is as old as Markdown messages; and in Troubleshooting that an image or PDF export of
the object can be drawn with the old version.
Left out: that columns with a long text get narrower, that words are split into shorter pieces, and "What it does not
change".
-->

# Tables in messages keep their words and numbers whole

_Requires Chatbox.qs 1.2.2 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can hold a table. When a table had too little room,
its words and numbers were split over several lines. Next to a column with a long text, a row count of 58892 could
stand there as 58, 89 and 2, one below the other. This happened on the sheet, in the image or PDF that you get from
Qlik Sense's own **Download as...**, and in every PDF, PNG and HTML file made with **Export conversation…**.

Words and numbers now stay whole as long as the table can be made to fit its message. A table that is too wide is
changed a little at a time, and no more than it needs:

1. There is less space around the text.
2. Long addresses, file paths and ids continue on the next line. Then a unit or a currency goes below its number.
3. The text gets smaller, down to 80% of the size of the message. After that, columns with a long text get narrower, and
   the text shrinks to 70%.
4. Long words are split.
5. The text gets smaller still, down to 55%, and words are split into shorter pieces.
6. A date such as 2026-12-24 continues on the next line after a hyphen, and a number such as 1 250 000 after a space.
7. Only then are numbers split.

The text never gets smaller than 9 pixels. When the object becomes wider, the table goes back to its usual look.

These also changed:

- **Values stay on one line** when they are alone in their cell: a date, a number written in groups, and a number with
  its unit or currency, such as 412 ms or SEK 480,000.
- **A long text keeps room for a few words on each line** beside other columns, as long as the table allows it.
- **Chinese, Japanese and Korean keep several characters on each line.** A short column could be one character wide.
- **The name of a category can go below the highlighted value** with **Show category labels** on, so that it takes less
  room from the other columns.

### Tables in exports look as they do on the sheet

In an exported file, every column after the first had too much space on its left, and column headings were not bold.
Tables there now look the same as in the object.

### When a table is still too tight

Numbers in a table with up to five columns normally stay whole, even in an object 300 pixels wide, or in an export with
three conversations side by side. A table with more columns can need more room. Make the object wider, or show fewer
conversations side by side. In an export, a conversation that is exported alone has twice the room for its tables that
it has beside others.

## What it does not change

- **The message itself.** Copied text and copied JSON are as they were.
- **Text still wraps between words.** A long text in a cell takes as many lines as it needs.
- **Plain text messages.** With **Message body** set to **Plain text**, a table is shown as it was typed.
- **Messages without a table** look as they did, on the sheet and in exports.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking exports of very long messages.
- The version gate assumes this ships in the next patch release; check the open release-please pull request's title.
- Proposed page: Usage, under **The body** in the list of what a message shows, in the 1.2 line, with the export part on
  Usage → Copying and exporting. A Troubleshooting entry, "Words and numbers in a table are split over several lines",
  fits 1.0, 1.1 and 1.2: it is true up to 1.2.1, and a table with many columns can still do it.
- On the sheet this goes back to 0.3.0, when Markdown was added. In exports it goes back to 1.0.0.
- A picture helps here: the same table before and after, in a narrow object. The table in the text above shows it well:
  a region, a number of rows and a long note.
- Checked with a test page that draws real messages and makes real exports in Chrome and in Safari's engine: 21 tables of
  the kinds people write, and 660 made at random with two to eight columns. In an object 300 pixels wide, 462 of the 660
  had a number split by 1.2.1, and 39 have one now, all with six columns or more. At 420 pixels it was 355, and is none.
  In an HTML file with three conversations side by side it was 576, and is 53.
