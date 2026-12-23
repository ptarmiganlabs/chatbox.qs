<!--
Published in ptarmiganlabs/chatbox.qs-docs#49, into the site's preview branch. Goran approved the page on
the preview on 2026-12-23. The v1.2 line only.
Page: Copying and exporting, under "Exporting the whole conversation": a new section "Where the export
starts", the Messages group and a new picture in "The dialog", the note and the footer of an export that
starts partway in "The title block", and a line in "What it does not do".
Differences from the draft: no version gate and no "Before 1.2.0", because 1.2.0 is the first release of the
v1.2 line. The draft says that the export holds every message once a selection has removed the message it
would start at. With several conversations that is true only of the one that lost its message, so the page
says that one is exported from its first message. Left out: that copying still takes every message, which the
page says under "Copying the whole conversation". What the draft says about Qlik Sense's own export is in the
draft on that export.
-->

# Export a conversation from the first message on screen

_Requires Chatbox.qs 1.2.0 or later._

## What changed

**Export conversation…** has always exported every message the object holds. Once you have scrolled, the
dialog now also asks how much of the conversation to export, under **Messages**:

- **All 214** exports every message, as before.
- **From the first one on screen (86)** starts at the first message you can see, a partly hidden one
  included, and exports everything after it. The messages above it are left out.

The numbers are how many messages each choice exports. **All** is chosen every time the dialog opens,
whatever you exported last, so nobody exports part of a conversation by accident. The format and the other
options are still remembered.

The place is the one you had when you opened the dialog. A selection made elsewhere on the sheet while the
dialog is open does not change it, unless it removes the message the export would start at.

### With conversations side by side

- **This one** starts at the first message on screen in the conversation you right-clicked.
- **All 3 shown, side by side** offers **From the first one on screen in each (90)**, and each conversation
  starts at its own. Where conversations scroll together, that is the row at the top; where they scroll
  freely, each starts where you left it.

A conversation that has nothing further down keeps its column, empty, when several are exported together.

### An export that starts partway says so

The title block has a line for it:

- _Starts partway: 128 older messages were left out._
- With **Newest first**, where the newer messages come first: _Starts partway: 128 newer messages were left
  out._

Without **Title with people, dates and counts**, the footer says _Not every message is included_. The
people, the dates and the counts in the title block are those of the messages exported, and the first
message is given its day and its sender, though the day or the sender's run of messages began above it.

The legend of highlight categories lists the ones that occur in what is exported. Before 1.2.0, exporting
one of several conversations could also list categories that occurred only in the others.

### In a small object

The dialog scrolls when it is taller than the object. Before 1.2.0 its edges could be cut off there.

## When the dialog does not ask

**Messages** is not shown when both choices would give the same export, or when the second would give none:

- at the top of the conversation, where the first message is on screen;
- with conversations that scroll together, for one whose messages all lie above the row at the top;
- once a selection elsewhere on the sheet has removed the message the export would start at, while the
  dialog was open. The export then holds every message.

## What it does not change

- **Every message is still the default.** Leave the choice alone and the export is what it always was.
- **Maximum messages** still decides which messages the object holds. An export can say both that it starts
  partway and that Maximum messages left messages out.
- **There is no choice of where to stop.** An export always runs to the end of the conversation.
- **Copy conversation as text** and **Copy conversation as JSON** still copy every message.
- **Qlik Sense's own image and PDF export** has no such choice. From 1.2.0 it always starts at the first
  message on screen, and it is still a single picture, cut at the object's frame.

---

## Notes for the publishing pass — remove before publishing

- The version gate assumes this ships as a feature in the next minor release; check the open release-please
  pull request's title. The same number is in the paragraphs on the legend and on small objects.
- Proposed page: Usage → Copying and exporting, under **Exporting the whole conversation**: the choice in
  **The dialog**, the new line in **The title block**, and one sentence in the section's opening paragraph.
- Screenshot to take: the dialog over a conversation scrolled partway, with **All** chosen.
- The counts, the notes and the files were checked with a build of this change installed in Qlik Sense
  (client-managed, May 2026): one conversation and conversations that scroll together, in both orders;
  conversations that scroll freely; and one of several on its own.
