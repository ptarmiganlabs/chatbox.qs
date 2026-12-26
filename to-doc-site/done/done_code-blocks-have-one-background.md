<!--
Not published. Goran agreed on 2026-12-26 that this one needs no page.
Why: nobody has to do anything about it, and the change is in the release notes of 1.2.6.
No page contradicts it: none of the four lines says how a code block looks, and none of the site's pictures shows one.
Looked at since, with the released 1.2.6 in Qlik Sense Enterprise on Windows May 2026, in Chrome: on a sheet with 14 code
blocks, each has one background, all lines start at the same place, and sizes and scrollbars are those of 1.2.5. Qlik Sense's
own image and PDF of the object have changed with it.
In the Safari app, Goran looked at that sheet while it still had 1.2.5: the scrollbars are right there. The new look of the
blocks has not been looked at in Safari.
-->

# Code blocks have one background, and their lines start at the same place

_Requires Chatbox.qs 1.2.6 or later._

## What changed

With **Message body** set to **Markdown**, a code block had a second, darker background behind each line of its code. And its
first line started 3 pixels further in than the lines below it, so that code with several lines did not line up.

A code block now has one background, and all its lines start at the same place.

## What it does not change

- **Code in a sentence**, which keeps a grey background of its own.
- **Exports** made with **Export conversation…**. Their code blocks looked right already.
- **The size of a code block**, and its scrollbar when a line is too long for the message.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: noticed in Qlik Sense while checking the scrollbars of code blocks for 1.2.5.
- The version gate assumes that this ships in the first release after 1.2.5; check the open release-please pull request's
  title.
- Probably not worth a page: nobody has to do anything about it, and no page says how a code block looks. If a page has a
  picture of a message with a code block, take it again.
- It has been so since markdown message bodies were introduced, in 0.3.0.
- Seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.5, in Chrome: the first line of a block with four lines started
  at 93.1 px, the others at 90.1. With the repaired style added to the open page, all four started at 90.1, and the block was
  as high as before, with the same scrollbar.
- Checked with a test page that draws the real object in Chrome and in Safari's engine, at every density, side by side, in a
  list and in a quote: heights, scrollbars and the space below are the same as before. Not tried in the Safari app.
- Qlik Sense's own image and PDF of the object use the object's styles, so they should change with it. Not looked at.
