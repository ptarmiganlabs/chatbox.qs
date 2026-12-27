<!--
Published in ptarmiganlabs/chatbox.qs-docs#70, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Pages, v1.1 and v1.2: Troubleshooting, a new entry, "Whole conversations are one selection behind"; Whole conversations, "Turning it
on", a box that leads there.
Corrected on the pages: the sentence "It happened in conversations of up to 1,000 rows" below is not the whole truth, and the pages
leave it out. With more rows, the object could hold a mix of both selections. That was found in the code, and tried with a stand-in for
the engine, not in Qlik Sense.
-->

# Whole conversations shows the selection you made, not the one before

_Requires Chatbox.qs 1.2.8 or later._

## What changed

With whole conversations on, versions 1.1.0 to 1.2.7 were one selection behind. You selected Ada, and nothing changed. You then
selected Göran, and got Ada's conversations. When you confirmed a lane's header, every lane stayed. The count in the bar, for example
_14 messages in 4 conversations · 14 matching the selection_, was one selection behind too.

It happened in conversations of up to 1,000 rows. No message said so.

Now the object shows the conversations of your selection as soon as it is made or confirmed.

**Until the object is updated**, turn whole conversations off and on again in the bar after each selection. The object then shows the
right conversations.

**A copy or an export has what the object showed.** One that was made with whole conversations on, after a selection, can hold the
conversations of the selection before. This goes for Qlik Sense's own downloads as well. If it matters, make it again.

## What it does not change

- **Your selections.** The selection bar and the other objects on the sheet were right all along.
- **With whole conversations off**, the conversation always followed the selection.
- **What whole conversations shows**: which selections stop narrowing, and which still narrow.

---

## Notes for the publishing pass — remove before publishing

- Not in [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89): found on 26 December 2026 in Qlik Sense Enterprise on
  Windows May 2026, on an object with 35 messages, while another fault of the same mode was repaired. In the same pull request.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- 1.0.0 and 1.0.1 do not have the fault: the tests for it pass on their source, and fail on that of 1.1.0 and 1.2.7. It came with the
  message order button.
- The 1,000 rows are the ones that come along with the layout. A conversation of 12,000 messages followed its selections when tried. One
  a little over 1,000 rows was not tried.
- Pages: an entry in `troubleshooting` for the v1.1 and v1.2 lines, near the top, since what it shows is wrong and looks right. The page on
  whole conversations describes how it should be, and needs no change.
