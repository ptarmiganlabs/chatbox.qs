# The bar shows its two lines one under the other

_Requires Chatbox.qs 1.2.8 or later._

## What changed

The bar above the conversation says up to two things on its left:

- the highlight summary, e.g. _3 selected values · 12 highlights in 5 messages_;
- while whole conversations is on, what is shown, e.g. _24 messages in 3 conversations · 8 matching the selection_.

They now stand one under the other, in the size of the rest of the bar. Before, they shared one row in small print, and both were
often cut short: in an object 900 pixels wide, for example.

The bar is a line taller while it has both.

## What it does not change

- **What the lines say**, and when they are there: **Show highlight summary** and **Show whole conversations** decide that, as before.
- **A line that doesn't fit beside the buttons** still ends in _…_, or moves above them in a narrow object. Point at it to read all
  of it.
- **A bar without either line.** It is as tall as it was, or lower.
- **The size of the conversation's own text.** **Text size** sets that. The bar keeps its own.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89), its point on the bar's small print.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Pages: **The bar above the conversation** in `usage`, at "On its left, the bar has the highlight summary", and **Turning it on** in
  `usage/whole-conversations`, where the bar's line is quoted. A sentence in each will do.
- Pictures that show the bar with a line in it have the small print: look at the ones on both pages, and take them again if it shows.
- Measured in Chrome with the object's own stylesheet, 1.2.7 against this change: with both lines the bar is 39 px high instead of
  29 at 900 px, and 86 instead of 70 at 560 px. A single line is as wide as its larger text, so it ends in _…_ at other widths than
  before. Not tried in Qlik Sense: look at the lanes & chips sheet before publishing.
