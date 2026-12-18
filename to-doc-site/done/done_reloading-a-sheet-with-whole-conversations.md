<!--
Published in ptarmiganlabs/chatbox.qs-docs#39, into the site's preview branch. Goran approved the pages
on the preview on 2026-12-18.
Pages: Troubleshooting in the v0.6, v1.0 and v1.1 lines, a new section 'Qlik Sense says "Invalid
parameters" when the sheet is reloaded'.
Differences from the draft: the older lines have it too, since their readers are the ones who see the
dialog; they are told that 1.1.0 fixes it. The pages do not say when the dialog appeared, nor that other
errors still show in the object's corner, which the whole conversations page already says.
-->

# Reloading a sheet with whole conversations no longer shows an error

_Requires Chatbox.qs 1.1.0 or later._

## What changed

Reloading the browser page on a sheet where an object shows whole conversations could bring up Qlik
Sense's own error dialog:

> An error occurred
>
> Invalid parameters

Under **Details** it said **Used state name**, with error code 8. It no longer appears.

The dialog was a false alarm. The conversation behind it was complete, and closing the dialog was all
it took.

It appeared when the sheet was opened again while Qlik Sense still held the session from the last
time, which it does for a while after a reload. The first visit never showed it. It happened in
analysis mode and while editing the sheet.

## What it does not change

- **What whole conversations shows**, and which selections narrow it.
- **The app.** Nothing in the object's settings caused the dialog, and nothing needs changing.
- **Other errors.** When the engine really cannot show whole conversations, the object still says so in
  its corner: _Whole conversations: the engine would not read the conversation in a state of its own_.

---

## Notes for the publishing pass — remove before publishing

- Found on the lab on 18 December 2026 while testing the message order button. Implemented on the same
  branch, `claude/message-sort-order-25ad0f`; no PR number yet. The gate assumes both ship in 1.1.0: if
  this ships in a patch release first, correct it.
- Target page proposal: the troubleshooting page if there is one, else the whole conversations page.
  The dialog's words are what people will search for.
