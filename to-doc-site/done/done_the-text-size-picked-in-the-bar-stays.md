<!--
Published in ptarmiganlabs/chatbox.qs-docs#75, into the site's preview branch. Goran approved the pages on the preview on
2026-12-27, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#77).
Page, v1.2 only: Using Chatbox.qs, "Density and text size": one sentence, and a 1.2.8 box. The older lines say nothing untrue.
Out of date below: the repair has been tried in Qlik Sense, on 2026-12-26 with a test build. A size of 20 pixels stayed through a
selection without messages.
-->

# The text size picked in the bar stays when a selection leaves no messages

_Requires Chatbox.qs 1.2.8 or later._

## What changed

**Text size** in the bar is the reader's own choice, for as long as the object is open. A selection that left no messages ended it
early: _No messages for the current selection._ took the conversation's place, and when the messages came back they were in the size
set in the property panel.

Now they come back in the size the reader picked.

## What it does not change

- **The setting still wins when it changes.** If **Appearance → Text size** is changed meanwhile, the conversation comes back in the
  new size, and the reader's earlier choice is gone.
- **The choice is still not saved.** Leave the sheet, or load it again, and the object starts with the setting.
- **Exports use the setting**, not a reader's choice.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89), its point on the reader's text size.
- The version gate assumes that this ships in the first release after 1.2.7; check the open release-please pull request's title.
- Page: **Density and text size** in `usage`, at "The Text size control in the bar is the reader's own". One sentence with a gate, or
  none: the page promises nothing that was untrue, so this could also be judged not worth a page.
- Seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.6. The repair is tested through the object, not yet in Qlik Sense.
