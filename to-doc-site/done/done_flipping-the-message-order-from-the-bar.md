<!--
Published in ptarmiganlabs/chatbox.qs-docs#38, into the site's preview branch. Goran approved the pages
on the preview on 2026-12-18. The v1.1 line only.
Pages: Usage, a new section "Message order" and the list of what the bar holds; Reference, the Show
message order button row and two messages; The data model, under "Maximum messages"; Copying and
exporting, under "Image and PDF exports".
Differences from the draft: no version gate, because 1.1.0 is the first release of the v1.1 line. The
site said that an export keeps the reader's scroll position. It starts at the top: corrected in #38 for
v1.1, and in #41 for v0.6 and v1.0.
-->

# Flipping the message order from the bar

_Requires Chatbox.qs 1.1.0 or later._

## What changed

A conversation reads like a chat: **oldest first, with the newest message at the bottom**. That has
always been the default of **Behaviour → Message order**, and it still is. What is new is that a reader
can flip it without opening the property panel:

- **Show newest first**, a button in the bar above the conversation, puts the newest message at the
  top. Pressed, it shows the newest first; pressed again, the oldest. It sits beside **Text size**.
- The choice is the reader's own, for as long as they have the object open. It gives way the moment
  **Message order** itself changes, so a developer who changes the order is not overruled by a reader's
  old pick; changing it back does not bring the pick back. Text size works the same way.
- **A flip starts the conversation again at its top**, at the first message in the new order: the
  newest after **Show newest first**, the oldest after pressing it again.
- **Behaviour → Show message order button**, right under **Message order**, takes the button out of the
  bar. It is on by default, also for objects already on a sheet.

## What it does not change

- **The default order.** A new object, and every object already on a sheet, shows the oldest message
  first, as before.
- **Where a conversation opens: always at the top**, on the first message in the order shown. With the
  oldest first, that is where the conversation starts, and the newest message is a scroll away at the
  bottom.
- **Which messages are shown, within Maximum messages.** When every row fits, a flip is immediate and
  shows the same messages the other way round.
- **Past Maximum messages, the order still decides which rows are kept**, as **Message order** always
  has: oldest first keeps the oldest rows, newest first the newest. So a flip on a conversation that
  is cut short reads the other end of the conversation, and the banner changes with it — for example
  from **Showing the oldest 5000 of 9000 messages. Filter to see the rest.** to **Showing the newest
  5000 of 9000 messages. Filter to see the rest.** The conversation on screen stays up, marked as
  reloading, until those rows arrive.
- **With whole conversations on, such a flip waits for an open selection.** While a selection in the
  object is waiting to be confirmed or cancelled, the button is disabled and its tooltip says
  **Message order: confirm or cancel the selection first**. Otherwise it works all the time.
- **If the engine cannot read those rows**, the conversation stays in the order it had, and the corner
  says **Message order: the engine could not read the other end of the conversation**. Press the button
  to try again.
- **Conversations side by side** still read the newest rows in either order, and still put the
  conversation with the latest activity on the left. The button flips the order of the messages within
  the lanes.
- **Nothing is saved.** The button changes no property; the next reader, and the same reader after the
  object is drawn afresh, starts from **Message order**.

## Copying and exporting

Copying the conversation, as text or JSON, and **Export conversation…** follow the order on screen. The
JSON's `order` says which it was.

An image or PDF export, including one in a story, is drawn **in the order the reader had** when it was
taken. It starts from the top, as the object does, not at the message they had scrolled to. This differs
from text size, where an export uses the setting rather than the reader's pick: in the other order, the
export would show the opposite end of the conversation from the one the reader had at the top.

---

## Notes for the publishing pass — remove before publishing

- Implemented on branch `claude/message-sort-order-25ad0f`; no PR number yet. Check the release that
  ships it: the gate assumes the `feat:` commit lifts the pending 1.0.2 to 1.1.0.
- Target page proposal: the usage page's bar section, beside "Density and text size", with the new
  switch in the Reference under Behaviour.
- Screenshot to capture: the bar with **Show newest first** pressed, beside **Text size**, over a
  conversation with its newest message at the top.
- Verified in Qlik Sense on 18 December 2026: the flip with 12,000 rows and a limit of 5,000, both ways;
  linked and free lanes, and Whole conversations; the switch in the panel; and an image export with the
  button pressed, which starts with the newest message.
