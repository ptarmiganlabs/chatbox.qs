<!--
Not published. Goran agreed on 2026-12-26 that this one needs no page.
Why: nobody has to do anything about it, and there was nothing to do about it before 1.2.5 either. The change is in the
release notes of 1.2.5.
No page contradicts it: none of the four lines says how the lines between the headers and those between the lanes stand.
-->

# The lines between lane headers meet the lines between the lanes

_Requires Chatbox.qs 1.2.5 or later._

## What changed

With **Show conversations side by side** on and **Scrolling** set to **Linked**, a line stands between two lane headers, and
goes on between the two lanes below. The two could be up to 11 pixels apart: the headers left room for a scrollbar that was
not there.

On a sheet that took two things at once: **Virtualize long conversations** off, and so few messages that there was nothing to
scroll. The headers and the lanes now always leave the same room.

## What it does not change

- **A sheet with Virtualize long conversations on**, which is the default. The lines met there already.
- **Scrolling** set to **Free**, where each lane has its header and its messages in a column of its own.
- **What a lane header shows**, and what a click on it selects.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while taking a picture for the documentation of 1.2.3.
- The version gate assumes that this ships in the first release after 1.2.4; check the open release-please pull request's
  title.
- Probably not worth a page: nobody has to do anything about it. If a page describes the setting **Virtualize long
  conversations**, check that it does not say that the lines are apart.
- It has been so since linked scrolling was introduced, in 0.4.0.
- Seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.4, in Chrome: two lanes, seven messages, the setting off. The
  line between the headers was at 510.9 px and the line between the lanes at 517.7. With the repaired style added to the
  open page, both were at 510.9.
- A snapshot of the object had the fault on a test page as well, with scrollbars as wide as Qlik Sense's. Snapshots in a
  story were not tried. In Qlik Sense's own image of the object (**Download as... → Image**) the lines met with 1.2.4 too,
  because the page that Qlik Sense draws it in keeps no room for scrollbars.
- In Safari's engine, with scrollbars as wide as Qlik Sense's, the lines can still be up to 2.5 px apart once there is
  something to scroll. Safari keeps the width of the system's own scrollbar free there.
