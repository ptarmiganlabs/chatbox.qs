# Tables in messages keep their words and numbers whole

_Requires Chatbox.qs 1.2.2 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can hold a table. When a table had too little room,
its words and numbers were split over several lines. Next to a column with a long text, a row count of 58892 could
stand there as 58, 89 and 2, one below the other. This happened on the sheet, and in every PDF, PNG and HTML file made
with **Export conversation…**.

Words and numbers now stay whole as long as the table can be made to fit its message. A table that is too wide is
changed a little at a time, and no more than it needs:

1. There is less space around the text.
2. Long addresses, file paths and ids continue on the next line.
3. The text gets smaller, down to 70% of the size of the message, and then closer to the lines beside it.
4. Long words are split.
5. The text gets smaller still, down to 55%.
6. Only then can numbers be split.

The text never gets smaller than 9 pixels. When the object becomes wider, the table goes back to its usual look.

A date such as 2026-12-24, or a number written in groups such as 1 250 000, now also stays on one line when it is
alone in its cell. With **Show category labels** on, the name of a category in a table can go below the highlighted
value, so that it takes less room from the other columns.

### Tables in exports look as they do on the sheet

In an exported file, every column after the first had too much space on its left, and column headings were not bold.
Tables there now look the same as in the object.

### When a table is still too tight

Numbers in a table with up to four columns stay whole even in an object 300 pixels wide, and in most tables with five.
A table with more columns needs more room. Make the object wider, or show fewer conversations side by side. In an
export, a conversation that is exported alone has twice the room for its tables that it has beside others.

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
- Checked with a test page that draws real messages and makes real exports in Chrome and in Safari's engine: 19 tables of
  the kinds people write, and 220 made at random with two to eight columns. In an object 300 pixels wide, 157 of the 220
  had a number split by 1.2.1, and 46 have one now. All but two of those have six columns or more. At 560 pixels it
  was 105, and is none. In an HTML file with three conversations side by side it was 191, and is 48.
