<!--
Published in ptarmiganlabs/chatbox.qs-docs#40, into the site's preview branch. Goran approved the pages
on the preview on 2026-12-18. The v1.1 line only.
Pages: Conversations side by side, "Reaching the conversations that do not fit" and "Which conversations
get a lane"; Usage, the bar; Searching and stepping; Highlighting keywords; Reference; Copying and
exporting. Every v1.1 screenshot that showed the old bar was retaken under a new file name, also on
Overview and Whole conversations.
Differences from the draft: no version gate, and no comparison with the old buttons or their old names,
because the v1.1 line describes 1.1 as it is.
-->

# Larger buttons in the bar, and paging from the lane headers

_Requires Chatbox.qs 1.1.0 or later._

## What changed

**The step buttons in the bar are about three times as large**, and look like buttons: the arrows for the
search matches, the keywords and the conversations. They used to be bare arrows of about 14 pixels, which
were hard to find and hard to hit. The bar itself is no taller on an object wide enough for one row.

**With conversations side by side, the lane headers have arrows of their own.** When there are more
conversations than fit, there is a blue button at each end of the row of headers, where the lanes run out:

- The one on the right brings the next conversations in the ranking, the one on the left the previous
  ones, a windowful at a time.
- Each says how many conversations there are that way, for example **8 ›**.
- With none left that way, the button stays where it is, greyed out, and a click on it does nothing.
- They work from the keyboard, and keep focus, so pressing **Enter** again goes on paging.

The bar still has the same two steps, around **1–4 of 12**. Their tooltips now call them **Previous
conversations** and **Next conversations**. They were **Earlier conversations** and **Later
conversations**, which read the wrong way round: the ranking starts with the most recently active, so
"later" led to conversations with _older_ activity.

**The line above the lanes, "4 of 12 conversations", is gone where it repeated the bar**, which leaves
more room for messages. It still shows in two cases:

- When **Maximum messages** cut the rows short, since it then says more: **4 of 12 conversations among the
  newest 5,000 of 12,000 rows**.
- In an image or PDF export, which has no arrows and no counter.

**Everything in the bar now has a tooltip that says what it does**: the search box, the counters, every
arrow, **Show whole conversations**, **Show newest first** and **Text size**. A tooltip names the keys
that do the same, and a toggle's says what the next click does. An arrow that is greyed out says why.

## What it does not change

- **Which** conversations there are and their order: latest activity first, on the left.
- **How many** are shown at once: still **Most conversations side by side** and the 220-pixel minimum.
- **What a click on a lane's header does.** The header beside an arrow still selects its conversation.
- **The keys**: F3 and Shift+F3 for matches, Alt with an arrow for keywords.
- Image and PDF exports, which show no buttons.

---

## Notes for the publishing pass — remove before publishing

- Implemented on branch `claude/toolbar-button-usability-828386`; no PR number yet. Check the release
  that ships it: the gate assumes it goes out with the pending 1.1.0.
- Target page proposal: Usage → Conversations side by side, "Reaching the conversations that do not fit",
  which names **Earlier conversations** and shows ◂ ▸; and the bar's own section for the tooltips.
- Other pages that quote **4 of 12 conversations**, or show the old arrows in a screenshot, need the same
  correction.
- Screenshot to capture: four of twelve conversations, stepped once, so both header arrows have a count.
- Verified in Qlik Sense on 18 December 2026: paging from the headers by mouse and by keyboard, with linked
  lanes; the search steps; the tooltips' text; the line above the lanes with and without a message limit; and an
  image export, which shows no arrows and keeps **4 of 6 conversations**.
