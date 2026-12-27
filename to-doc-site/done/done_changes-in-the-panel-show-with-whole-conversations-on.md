<!--
Published in ptarmiganlabs/chatbox.qs-docs#71, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Pages: Troubleshooting, in all four lines, since every version since 0.6.0 has the fault: a new entry, "A change in the property panel
does not show". Whole conversations, v1.2 only, "Turning it on": the 1.2.8 box mentions it.
Added on the pages: turning Show whole conversations off and on in the property panel helps too, not only the button in the bar. Both
were tried on the source of 0.6.0, 0.6.5, 1.0.1, 1.1.0 and 1.2.7.
-->

# Changes in the property panel show with whole conversations on

_Requires Chatbox.qs 1.2.8 or later._

## What changed

With whole conversations on, some of what you changed in the property panel did not show:

- another dimension or measure, or another expression in one, the message text for example
- a field under **Message metadata**, set or cleared

The conversation stayed as it was, as if the change had no effect, until whole conversations was turned off and on again in the bar or
the sheet was loaded again. Now it shows as soon as you make it, as with whole conversations off.

## What it does not change

- **Settings that only decide how the conversation looks**, such as its density. They always showed at once.
- **What whole conversations shows**: which selections stop narrowing, and which still narrow.
- **What is saved.** The object still reads a copy of its own data, which lives in your session only. That copy is what follows your
  changes now.

---

## Notes for the publishing pass — remove before publishing

- Not in [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89): found while its point on the sort was tried in Qlik
  Sense Enterprise on Windows May 2026.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Pages: an entry in `troubleshooting` for every line, "A change in the property panel does not show", with the way out. The fault is in
  every version since 0.6.0, where whole conversations came.
- In 1.1.0 to 1.2.7 the mode had a second fault, with a draft of its own: it was one selection behind. The two entries are best next to
  each other.
