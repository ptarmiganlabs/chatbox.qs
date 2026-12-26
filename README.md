<p align="center"><img src="docs/logo/chatbox-qs-logo-256.png" alt="Chatbox.qs logo" width="140"></p>

<h1 align="center">Chatbox.qs</h1>

<p align="center"><strong>Chat-style conversations from the Qlik Sense data model</strong></p>

<p align="center">
<a href="https://github.com/ptarmiganlabs/chatbox.qs/releases"><img src="https://img.shields.io/github/v/release/ptarmiganlabs/chatbox.qs?include_prereleases" alt="Latest release"></a>
<a href="https://github.com/ptarmiganlabs/chatbox.qs/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="License: MIT"></a>
<a href="https://github.com/sponsors/ptarmiganlabs"><img src="https://img.shields.io/badge/Sponsor-%E2%9D%A4-db61a2?logo=githubsponsors" alt="Sponsor Ptarmigan Labs on GitHub"></a>
</p>

<p align="center">
<a href="https://chatboxqs.ptarmiganlabs.com">Documentation</a> ·
<a href="https://github.com/ptarmiganlabs/chatbox.qs/discussions">Questions</a> ·
<a href="https://github.com/ptarmiganlabs/chatbox.qs/issues">Report a bug</a> ·
<a href="https://github.com/sponsors/ptarmiganlabs">❤️ Sponsor</a>
</p>

<p align="center">
  <img src="docs/img/chatbox-qs-demo.gif" alt="Chatbox.qs on a Qlik Sense sheet: three customer chats side by side with products, carriers and order numbers highlighted; one conversation is picked from its header, then searched for tomorrow" width="880">
</p>

Render chat-style conversations from the Qlik Sense data model — message bubbles for two parties
talking back and forth, extending to any number of participants.

Part of the [.qs Library](https://github.com/ptarmiganlabs) from Ptarmigan Labs.

## ❤️ Support the project

Chatbox.qs is free and open source, under the MIT licence. If you use it, please consider sponsoring its development: sponsorships pay for maintenance, bug fixes and new features, and keep the project going.

**[❤️ Sponsor Ptarmigan Labs on GitHub](https://github.com/sponsors/ptarmiganlabs)**

Other ways to help:

- ⭐ **Star the repository**: it helps others find the project.
- 💬 **Share your feedback** in [Discussions](https://github.com/ptarmiganlabs/chatbox.qs/discussions): tell us how you use it.
- 🐛 **Report issues** in [Issues](https://github.com/ptarmiganlabs/chatbox.qs/issues).
- 🍴 **Contribute**: pull requests are welcome.

_Maintained by [Göran Sander](https://github.com/mountaindude) and supported by [Ptarmigan Labs](https://ptarmiganlabs.com)._

---

## What it does

- Message bubbles with per-participant colour, avatars and author grouping
- Rich per-message metadata — timestamps, badges, accent colours, avatars — carried by
  attribute expressions, which cost nothing against the engine's page budget
- Virtualized rendering, so a long transcript stays responsive
- Click-to-select on a participant or a message, honouring Sense selection state
- **Conversations side by side**, a lane per thread, scrolling linked in time or freely
- **Message kinds as chips** above the text
- **Highlights keywords** — the values of a field — wherever they occur in the messages, coloured by
  category, with a legend, an overview ruler and click-to-select
- **Search** within the conversation shown, stepping from match to match
- **Copy the conversation** as a readable transcript or as JSON, from the object's context menu
- **Export the whole conversation** — not only the part on screen — as a PDF, as PNG images sized for
  slides, or as an HTML file, from the object's context menu
- Message text can be selected and copied with the mouse
- Detects the one data-model mistake that silently corrupts a chat view: a non-unique message id

## Data contract

The extension needs **one hypercube row per message**. A straight hypercube emits one row per
distinct combination of dimension values, so the message id **must be unique** — otherwise separate
messages merge into a single bubble. The extension detects that and warns rather than showing you a
quietly wrong conversation.

Choose a **conversation model** under _Conversation_ in the property panel **before adding
dimensions** — it decides which role each new dimension gets. Switching later never changes the role
of a dimension that is already there.

### Participants (default)

One dimension holds every speaker. Use it for group chats, or any conversation where who a message
went to does not matter.

| Slot        | Role                  | Notes                                                                                                                            |
| ----------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Dimension 1 | Message ID            | Must be unique per message                                                                                                       |
| Dimension 2 | Participant           | The speaker. Selections act on this                                                                                              |
| Dimension 3 | Conversation / thread | Optional                                                                                                                         |
| Dimension 4 | To                    | Optional — adds recipients to the bubbles                                                                                        |
| Measure 1   | Message text          | `Only([MsgText])` — a measure, so long bodies never become selectable field values                                               |
| Measure 2   | Integrity probe       | `Count([MsgId])` — detects merged bubbles. Count a field only the messages table has instead when the id also keys another table |
| Measure 3+  | KPIs                  | Optional                                                                                                                         |

### From → To

A sender and a recipient dimension, for one-to-one conversations — an agent's chats, a DM export.

| Slot        | Role                  | Notes                                                                          |
| ----------- | --------------------- | ------------------------------------------------------------------------------ |
| Dimension 1 | Message ID            | Must be unique per message                                                     |
| Dimension 2 | From                  | The sender. Selections act on this                                             |
| Dimension 3 | To                    | The recipient, one per row                                                     |
| Dimension 4 | Conversation / thread | Optional                                                                       |
| Measure 1   | Message text          | `Only([MsgText])`                                                              |
| Measure 2   | Integrity probe       | Count a field only the messages table has, e.g. `Count([MsgText])` — see below |
| Measure 3+  | KPIs                  | Optional                                                                       |

- **One recipient per row.** A message to several people arrives as one row per recipient and is
  shown as one bubble listing them all. Store recipients one per row — split a stored list with
  `SubField()` in the load script.
- **A message's rows must agree.** They fold into one bubble only when their text and their
  Timestamp (numeric) are the same; rows that differ show as separate messages, flagged as sharing an
  id.
- **Spell each person identically** in From and To. People are matched by exact, case-sensitive text.
- **Keep _Include null values_ on for To.** Unticking it silently drops every message without a
  recipient, and nothing downstream can detect that.
- **Maximum messages counts rows**, so a message to 20 people uses 20 of the budget (see
  [Maximum messages](#maximum-messages)). Data export likewise has one row per recipient.
- **Why not `Count([MsgId])` for the probe:** a From → To model usually links messages to a
  recipients table by that id, and counting a key field counts the linked table's rows — every group
  message would be reported as merged.

### Maximum messages

**Behaviour → Maximum messages** (default 5,000) caps the rows read. When the cube has more, which rows
are kept follows what is shown first:

- **Message order** _Oldest first_ keeps the **oldest** rows, where the conversation starts.
- _Newest first_ keeps the **newest**, and so do **conversations side by side**, in either order.
- A reader's **Show newest first** in the bar counts as the order too: flipping it past the limit reads
  the other end of the cube. Within the limit every row is already read, and the flip is immediate.

A banner says which, e.g. **Showing the newest 5,000 of 9,000 messages. Filter to see the rest.** Where the
limit falls part-way through a message's rows — one per recipient — its details say some recipients may
be missing.

A table linked to a dimension — people, threads — adds a row for each of its values that has no message,
and those rows come last in the cube. When the newest rows are read, they are found and left out first,
so they never take the place of a message. Oldest first reads them only once every message row fits.

## Two-sided layout

With **Layout** set to _Two-sided_, every conversation — a thread, or a From → To pair — is resolved
on its own:

- **Own participant** goes right in every conversation they are part of, however many people are in
  it. Write the name as it is in the participant dimension, such as `Anna Berg`, or an expression that
  gives it. Upper and lower case do not matter.
- Otherwise, in a two-person conversation the person with **the most different people to talk to** goes right, so an
  agent or an inbox owner stays on one side throughout. On a tie, whoever wrote last goes right — a
  single two-person chat looks exactly as it always has.
- A group message goes right only when its sender is on the right in each of its pairs. Three or more
  people with no Own participant among them stay left.
- The **Own message (1/0)** metadata expression outranks all of this: 1 or true puts a message on the
  right, 0 or false on the left, and null leaves it to these rules. `Only([Direction]) = 'outbound'`
  works as it reads.

Automatic sides are worked out from the messages currently loaded, so narrowing a selection to one
conversation can move them. For sides that never move, set Own participant or the Own message
expression.

### The person who is signed in

`=OSUser()` alone rarely works as Own participant. On client-managed Qlik Sense it gives a text such as
`UserDirectory=CORP; UserId=anna.berg`, not a name, and when nobody has that name the automatic rules
decide, without a message. With each person's user id in the data model, here in a field `UserId`
linked to the participant field `Author`, either of these puts the reader on the right:

- As the **Own message (1/0)** metadata expression, which decides every message and guesses nothing:

    ```text
    Lower(Only([UserId])) = Lower(SubField(OSUser(), 'UserId=', 2))
    ```

- As **Own participant**, which looks the name up. Conversations the reader is not part of still follow
  the automatic rules:

    ```text
    =Only({1<UserId={"$(=SubField(OSUser(), 'UserId=', 2))"}>} Author)
    ```

## Conversations side by side

Switch on **Show conversations side by side** under **Conversation** to show several conversations next to
each other: a lane per value of the _Conversation / thread_ dimension, each headed by its name and how
many messages it has.

- **Which conversations:** the ones with the latest activity — the latest timestamp, or where there is
  none, the latest place in the cube — most recent on the left. **Most conversations side by side** (1–10,
  default 4) caps them, and a narrow object fits fewer, each lane at least 220 pixels wide. When some are
  not shown, the bar says so, e.g. **1–4 of 12**; select conversations to choose which. A line above the
  lanes says it when the message limit cut the rows short, e.g. **4 of 12 conversations among the newest
  5,000 of 12,000 rows**, and in an image or PDF export, which has no such counter.
- **Linked scrolling** (the default) lines the lanes up in time, with one scrollbar for all of them.
  Messages are laid out in rows: a row holds at most one message per lane, everything in a row follows
  everything above it, a row never crosses a day, and messages side by side were sent within **Group
  messages within (seconds)** (Appearance, default 120) of each other — after a longer pause, a message
  starts a row of its own, below. A quiet lane shows gaps while another talks.
- **Free scrolling** gives each lane its own list and scrollbar, packed without gaps, and each keeps its
  place when a selection changes the others.
- Messages without a thread share a **(no conversation)** lane.
- **A click on a lane's header selects that conversation**, through the object's own selection mode:
  pick one header, then another, then confirm or cancel them together, exactly as a filter pane works.
  A header you have picked is drawn in green, and a second click on it takes it back. The lanes stay
  as they were until you confirm, so there is always something left to pick. The **(no conversation)**
  lane has no value behind it and is not clickable. A click Qlik Sense refuses — the field is locked —
  says so in the corner and ends the selection, since Sense has already let go of everything picked
  in it.
- **When there are more conversations than fit**, the arrows at the two ends of the lane headers bring
  the next or the previous ones, a windowful at a time, down the same ranking, and say how many there
  are that way: **8 ›**. An arrow with none left that way stays, greyed out. The bar has the same two
  steps, around **1–4 of 12**. A selection that leaves fewer conversations pulls the
  window back on its own; otherwise it stays where you put it.
- Needs a _Conversation / thread_ dimension; without one, a banner says so and the conversation shows as
  one.

Everything else works across the lanes. Two-sided layout sides each lane's conversation on its own.
Search and the step keys go through the matches in time order with linked scrolling, and lane by lane
with free scrolling, where each lane has an overview ruler of its own. **↑** and **↓** move within a lane,
**←** and **→** to the next one. Automatic details open as an overlay, not a side pane that would squeeze
every lane. An image or PDF export shows the lanes the reader saw, from where they were in each.

**Automatic density follows each lane's width, and with lanes that usually means ultra.** A lane is at
least 220 pixels wide and the object fits as many as it can, so most lanes are 220–320 pixels wide —
and at 320 pixels or less, automatic **Density** is **ultra**: no avatars, 11-pixel text, the tightest
spacing. An 810-pixel object showing three conversations gets three 270-pixel lanes, all ultra. Lanes
come out wider, and roomier, only when the object is wide for its **Most conversations side by side**,
or there are fewer conversations than fit: 1,400 pixels with four lanes gives 350-pixel lanes at
compact. This is deliberate — a lane is as narrow as a small tile, and is drawn like one. For avatars
and more room, set **Density** under **Appearance** to compact or comfortable; it applies to every lane.
**Text size**, also under **Appearance**, sets the size of the text on its own.

With lanes, the newest rows are read, up to **Maximum messages**, so a limit that cuts the rows short
leaves out older conversations, not the latest. The conversations are then counted among the rows read,
and the line above the lanes always says so, e.g.
**4 of 12 conversations among the newest 5,000 of 9,000 rows**, or
**3 conversations among the newest 5,000 of 9,000 rows** when every conversation read has a lane — an
older one that was not read may be missing a lane.

## Whole conversations

Select `Author = Ada` and Qlik answers the question it was asked: the lines Ada wrote. The question
the reader usually meant is _which chats is Ada in_ — and for that, **Show whole conversations** under
**Conversation** reads the exchange back.

- A conversation is in scope when **any** of its messages survives the selection. Inside those
  conversations the selections on **Participant**, **From** and **To** stop narrowing, so the replies
  Ada answered and the answers she got come back with her own messages.
- **The highlight field and the category field stop narrowing too.** A keyword picks out which
  conversations are worth reading, not which lines of them: select the category _ops_ and you get the
  chats where ops came up, whole, with the ops keywords marked — not the four lines that said so.
- **Every other selection still narrows.** Pick a date as well and you see that day's messages of
  Ada's chats, not the whole history.
- The messages that match the selection are drawn as they always are; the rest are dimmed, because
  they are there to give the others their context. The bar says which is which, e.g. **24 messages in
  3 conversations · 8 matching the selection** with conversations side by side, or
  **57 messages · 12 matching the selection** without.
- A message belonging to no conversation has no conversation to be in scope of, so it is shown
  whenever the other selections leave it, whoever wrote it.
- The button in the bar flips it for one reader, for as long as the object is open; the setting is
  what everyone else starts with, and a change to it drops the reader's own choice.

**It needs the Message ID, the people and the conversation dimensions to be fields**, not expressions: freeing a field
from a selection means naming it, and bounding a conversation means selecting in one. Where one of them
is an expression the button is disabled and says so, rather than widening some conversations and not
others.

**It needs the object in the default state.** It widens against the default state's selection, so an
object that reads in an alternate state has the button disabled,
saying which state it is in, rather than showing conversations chosen by selections it does not
follow.

Under the hood the object reads a **copy of its cube in an empty session alternate state** — the only way to
re-read an expression as it is written, since the message body is your measure and nothing can be
injected into it. The object's own cube is untouched and stays in the default state, so selections
behave exactly as they always have. Nothing is written to the app: the state and the copy both live
only in your session, the state never appears among the app's alternate states, it never shows in the
selection bar, and nothing is ever selected in it. An image or PDF export is drawn without an engine,
so it cannot make that state: it shows the messages the reader had on screen when it was taken, widened
or not.

A widened conversation holds more messages than a narrow one, so **Maximum messages** is reached
sooner; the banner says when it was.

**What it costs.** The widened cube is bounded by an expression over the message id, so the engine
weighs every message in the app, not only the ones **Maximum messages** reads. On a 12,000-message
app that is under a tenth of a second; it grows with the table, so on a very large one expect the
first draw after a selection to take noticeably longer than the strict view. The cost is the same
whether or not anything is selected: the mode being on is what builds the widened cube.

## Clicking a message

Set under **Behaviour → Clicking a message**:

- **Selects the participant (sender)** — the default.
- **Selects the recipient** — who the clicked message went to (From → To).
- **Selects the conversation** — the message's thread when it has one. Without a thread, in From →
  To, it selects everyone in the exchange in both From and To, so the view narrows to it with both
  sides kept. A message with no recipient belongs to no exchange, so there it is not offered.
- **Selects the message**, **Opens the details** or **Does nothing**.

A single value toggles, as a click in Sense always has. A set of values replaces that field's
selection, because toggling a set flips each value on its own.

As on a native chart, a click selects nothing while the sheet is being edited, in an image or PDF
export, or while Sense holds the object inactive; the message then shows no pointer. **Opens the
details** still opens them, and so does the **Details** link: reading a message selects nothing.

A click Qlik Sense refuses — the field is locked — says so in the corner, naming the field, and
ends the selection rather than leaving the confirm bar over nothing: when Sense refuses one value it
lets go of every value picked in that selection, so there is nothing left to confirm.

**A click on the avatar does what a click on the message does** — it is the same message, pointed at
from a finger's width to the left. The picture stays out of the keyboard's way: the bubble beside it
already offers the action, and a second tab stop on every row is what the roving tabindex exists to
prevent.

Per-message metadata is configured under **Message metadata** in the property panel. Each expression
must aggregate — `Only([Field])`, not a bare field reference. A leading `=`, which the expression editor
adds, makes no difference.

### Timestamps and days

**Timestamp (numeric)**, e.g. `Num(Min([SentAt]))`, places messages in time: which of a sender's
messages share a header, where the **Date separators** (Appearance) start a new day, and which messages
share a row side by side. It also sets their order: the Message ID is sorted by the timestamp, and by the
id only where two messages share a timestamp, so ids need not rise over time. Without it, messages follow
the Message ID in numeric order. **Timestamp (display)**, e.g. `Only(Time([SentAt]))`, is the time shown
with each message.

- The sort is saved with the object while the sheet is edited. Until then, and in an app nobody can edit,
  each reader's session applies it without saving, so a new version sorts an existing chat at once.

- A Qlik timestamp has no time zone, so a message stays under the date the data holds wherever the
  reader is: a message at 23:30 on 8 September is under 8 September in Stockholm and in New York alike,
  as the time shown with it says. A copied transcript's date lines are the same days.
- **Today** and **Yesterday** are the reader's own, by the reader's clock. An image or PDF export, and a
  snapshot in a story, keep them as they were when it was taken.
- A numeric timestamp in Unix time, seconds or milliseconds since 1970, is taken as a real moment in time
  instead, and dated by the reader's clock.

### Message kinds as chips

Switch on **Show kinds as chips** under **Message metadata**, after the **Message kind** expression, to show a message's kinds as chips above its
text — tags, labels, a ticket's categories.

- A message can have several kinds. `Only()` returns nothing for a message with more than one, so join
  them in the expression: `Concat(DISTINCT [MsgKind], ',')`.
- **Kinds are separated by** says what to split on: a comma, a semicolon, a vertical bar, or nothing, to
  keep the whole text as one kind. A comma also splits a value such as `1,000`. Values are trimmed, and a
  kind that repeats is shown once.
- **Most chips per message** (1–20, default 3) caps the chips on a bubble; the rest fold into one **+N**
  chip whose tooltip names them. At most 100 kinds are kept per message.
- A message made of several rows — one per recipient, say — shows the kinds of all of them.
- The details list every kind. Chips are not searched, and a click on one is a click on the message.

## Highlighting keywords

The values of a field — keywords, product codes, the e-mail addresses and phone numbers a text-mining
step found — can be highlighted wherever they occur in the messages, and coloured by the category
another field puts them in. It works the same way as in
[Textview.qs](https://github.com/ptarmiganlabs/textview.qs).

Set under **Highlights**:

- **Highlight field** lists the app's fields; **…or type a field name** takes a hidden field, or any
  field when the list cannot be read. `match` and `[match]` both work.
- **Which values:** the values selected in the field, as long as the other selections leave them
  possible. With nothing selected there, the values the other selections leave possible — so picking a
  category and a conversation lights that category's values up. **Highlight possible values** turns that
  second rule off. The field does not have to be associated with the messages: a data island works.

| Setting                            | Default | What it does                                                                                |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| **Highlight possible values**      | On      | With nothing selected in the field, highlight the values that are possible.                 |
| **Most values to highlight**       | 1000    | From 1 to 10,000. When there are more, the first in the field's text order count.           |
| **Select by clicking a highlight** | On      | A click on a highlight selects its value instead of doing what a click on the message does. |
| **Match case**                     | Off     | On: "Istanbul" no longer highlights "ISTANBUL".                                             |
| **Whole values only**              | On      | Off: a value is highlighted inside longer words too.                                        |
| **Flexible whitespace**            | On      | Off: spaces and line breaks must match exactly.                                             |
| **Show highlight summary**         | On      | The line above the conversation, e.g. "3 selected values · 12 highlights in 5 messages".    |

Values are matched in the text a message shows: a markdown message's rendered text, where a value can
run across bold, italic, links and code, but never from one paragraph, list item or table cell into
the next.

### Categories and colours

Set under **Categories**, which appears once a highlight field is set:

- **Category field** groups the values. A value without a category is highlighted in grey and counted
  under **No category**; a value in several categories is tinted in the first of them by name and underlined in all.
  A category field in a data island gives every value every category.
- **Colour expression** is evaluated for each category and returns a colour — `RGB(68, 119, 170)`,
  `ARGB()`, `HSL()`, `Color(3)`, or text such as `'#4477aa'` or `'steelblue'`. Type it as plain text; a
  leading `=` is optional. Without one, categories take the theme's colours by their element number,
  so a category keeps its colour whatever is selected — and can share a colour with an author.
- **Show legend** lists the categories with how many highlights each has across the conversation;
  hovering says in how many messages. **Show category labels** puts each highlight in a box with its
  category names after it, for readers who cannot rely on colour.

### Clicking highlights and chips

- A click on a highlight selects its value in the highlight field — every spelling it stands for — and
  a click on a legend chip selects its category. Ctrl+click or Cmd+click adds or removes; clicking the
  only selected chip clears it. These select directly, like a filter pane: a selection pending in the
  object's own selection mode is confirmed first. They cannot be held pending behind Sense's own
  confirm tick, which belongs to the values in an object's own hypercube, and the highlight field is
  not one of them. The corner says what was selected and in which field, since that field is often in
  no object on the sheet; a Ctrl or Cmd click says nothing, because whether it added or removed is not
  something the object can tell.
- A highlight inside a link leaves the click to the link.
- Nothing is selected in edit mode, in an image or PDF export, or while **Select by clicking a
  highlight** is off. A click that selects nothing — a locked field, an engine error — says why in the
  corner.

### Messages

Warnings and errors are banners above the conversation, whatever the switches say: **The highlight
field X is not in the data model**, **The highlights could not be calculated: Qlik engine error N**,
**N values selected in X, but excluded by other selections**, **The first 1,000 of 20,017 selected
values**, **… their categories filled 20,000 rows**, **the search stopped early**, and the category and
colour expression problems. Information — the counts, **Select values in X to highlight them**, **No
values of X are possible with the current selections** — is the summary line.

### In the data model

- A keyword table linked to the messages by Message ID makes the id a key field: count a field only the
  messages table has in the integrity probe, such as `Count([MsgText])` (see
  [GOTCHAS 11](docs/GOTCHAS.md)).
- Load number-like keywords with `Text()`: a field loaded without it keeps one spelling for
  `0701234567` and `701234567`, and only that spelling is highlighted.
- With a category field, at most 20,000 value and category rows are read; the summary says when that leaves values out.

## Searching messages

A search box at the top of the object finds what is typed in the conversation shown, independently of
Sense's search and of the highlights. It looks in the message text — a markdown message's rendered
text — and in the names in each message's header line, where the header is shown: a sender's following
messages share one header, and recipients folded into "and N more" are not searched. It ignores case,
treats any run of spaces and line breaks alike, and finds text inside longer words. Kind chips are not
searched. Nothing is selected.

- Matches are marked in orange; the counter says **3 of 12**, **12 matches** or **No matches**.
- Typing is searched after a short pause, and the first match from where you are reading becomes
  current. The query stays when a selection changes the conversation.
- **Show search box** under **Appearance** hides it.

## The bar above the conversation

The controls sit in groups, each a tinted pill, so one is never mistaken for another:

- **The find box** — what is typed, how many matches there are, and arrows up and down to step them.
- **Keywords** — a swatch drawn as this conversation's highlights are drawn, how many there are, and
  arrows left and right to step them. It appears while there are highlighted values.
- **Conversations** — **‹ 1–4 of 12 ›**, with conversations side by side and more of them than fit.
- **Show newest first**, **Text size**, and whatever else the view offers.

Every control has a tooltip that says what it does, with the keys that do the same. On a narrow object
the groups move below the highlight summary rather than squeezing it.

### Text size

**Text size** sets how large the conversation is drawn: the message bodies, the names, the times, the
badges and the kind chips. The bar keeps its own size, so the controls never move under the pointer as
you try sizes, and **Density** goes on deciding spacing, padding and avatars.

- **Follow density** is the default and is what the object has always done: 13, 12 or 11 px as the
  density resolves.
- **Text size** under **Appearance** sets what a reader starts with; the control in the bar is their
  own, for as long as the object is open, and gives way the moment the setting itself changes.
- **Show text size control** under **Appearance** takes it out of the bar.

### Message order

The conversation reads like a chat: **oldest first, with the newest message at the bottom**. That is
the default of **Behaviour → Message order**; _Newest first_ starts at the other end. Either way it
opens at the top, on the first message in that order.

- **Show newest first** in the bar is the reader's own, for as long as the object is open. Pressed,
  the newest message is at the top. It gives way the moment **Message order** itself changes, so a
  developer who changes the order is not overruled by a reader's old pick.
- A flip starts the conversation again at its top, at the first message in the new order.
- When a flip has to read other rows (see [Maximum messages](#maximum-messages)) and the engine cannot
  read them, the conversation stays as it was and a notice in the corner says so. With **Whole
  conversations** on, such a flip also has to wait: the button is disabled while a selection in the
  object is waiting to be confirmed or cancelled.
- Copying and exporting follow the order on screen, and so does an image or PDF export, which starts at
  the first message on screen.
- **Show message order button** under **Behaviour** takes it out of the bar.

## Stepping and the overview ruler

The find box and the keywords are stepped separately, each keeping its own place and its own counter.
The find box's buttons, F3 and Ctrl+G go through the search matches; the keyword buttons and Alt with
an arrow go through the highlights. Steps wrap around at either end, and the one you stepped to last is
the one outlined.

The **overview ruler** beside the conversation shows where the search matches are while something
is typed, and the highlights otherwise, a tick per place, in the categories' colours; hover to count them, click to go there. It appears only while there
are some, so an object with no highlight field and nothing typed never shows one, whatever **Show
overview ruler** under **Appearance** says.

| Keys                                                                | What they do                                                                                                                |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Ctrl+F** (**Cmd+F**)                                              | Goes to the search box, from inside the object.                                                                             |
| **Enter** / **Shift+Enter** in the search box                       | The next or the previous match.                                                                                             |
| **F3** / **Shift+F3**, **Ctrl+G** / **Ctrl+Shift+G** (Cmd on a Mac) | The next or the previous search match.                                                                                      |
| **Alt+↓** / **Alt+↑**                                               | The next or the previous highlight.                                                                                         |
| **Enter** on a message                                              | Selects the value of the highlight stepped to; otherwise, details.                                                          |
| **Enter** or **Space** on a message's copy button or **Details**    | Presses that button. **Enter** on a link opens the link.                                                                    |
| **Tab**                                                             | Goes to the message you were at last, or to the first; then to its buttons, its links and any code that is too wide for it. |
| **↓** / **↑**, **Page Down** / **Page Up**, **Home** / **End**      | One message on or back, ten, or the first and the last. With conversations side by side, in the same lane.                  |
| **←** / **→** on a message, with conversations side by side         | The neighbouring lane's message: in the same row, or where it is read.                                                      |
| **←** / **→** on code that is too wide for its message              | Scrolls the code.                                                                                                           |
| **Escape**                                                          | Closes the details, lets go of the place stepped to, then leaves the object. In the search box: clears it, then leaves.     |

In Qlik Sense, press **Enter** on the object to go into it; until then the keys are the sheet's. The conversation is one stop for
**Tab**, however many messages it has, and an outline shows which message has the keyboard. A click on a message takes the keyboard
there as well. Once you have scrolled away from that message, the keys go on from the one at the top of what is on screen. In
Safari, **Tab** passes over links, as it does on every web page; **Option+Tab** reaches them.

Before 0.6.0 one pair of buttons stepped both, and F3 meant the search matches while something was
typed and the highlights otherwise — one key with two meanings, depending on a box you may not have
been looking at. F3 and Ctrl+G now mean the find box and nothing else.

## Copying a conversation

Right-click the object for **Copy conversation as text** or **Copy conversation as JSON**. Both copy the
messages the object shows under the current selections, in the order shown.

**One message on its own** is copied from the button in the bubble's upper corner, which appears
under the pointer or the keyboard. It copies the two lines a whole transcript gives that message — the sender, every recipient
and the time, then the message as it was written — so a message copied alone reads like a message
copied among the rest. **Show copy button on messages** under **Appearance** takes it away, and an
image or PDF export never has it.

- **Text** is a transcript: the date (YYYY-MM-DD) where a new day starts, the day its separator shows,
  then for each message a line with the sender, every recipient and the time as the object shows it,
  then the message as it was written.
- With **conversations side by side**, both copy the conversations shown one after another rather than
  interleaved as linked lanes show them; the text puts each under a line naming it.
- **JSON** starts with a summary of what was copied, under `conversation`: the number of `messages`; the
  `rows` the conversation holds and how many were read (`rowsRead`); whether **Maximum messages** cut them
  short (`truncated`) and whether it kept the `"oldest"` or the `"newest"` (`truncatedTo`, null when
  nothing was cut); the `order`; and, side by side, how many `conversations` are shown of how many.
- It then holds each message's id, `author` (the sender), recipients, thread, time, kind, badge, format, body and KPIs,
  and, while highlighting is on, its highlights with their values, categories and offsets — into the
  body, or into `plainText`, the text a markdown message shows — after a summary of the highlight field
  and the counts per category. Search matches are not included.
- A message's `time` is its **Timestamp (numeric)** in ISO 8601. A Qlik timestamp has no time zone, and
  neither has `time`, e.g. `"2026-09-08T23:30:00.000"`: the date and time the data holds, the same
  whoever copies it, a local time in whatever zone the data was recorded in. Only a timestamp in Unix
  time (see [Timestamps and days](#timestamps-and-days)) is a real moment, written in UTC with a `Z`,
  e.g. `"2026-09-08T21:30:00.000Z"`. `timeText` is the time as the object shows it.
- `schemaVersion` is 2. Version 1, in 0.4.0, wrote a `Z` on every `time`, UTC or not. `exportedAt`, when
  the copy was made, is always UTC.

Message text can also be selected and copied with the mouse; a drag that selects text does not count
as a click on the message.

## Exporting a conversation

Right-click the object for **Export conversation…**. It exports **every message the object holds**
under the current selections, the ones scrolled out of sight too, as a PDF, as PNG images or as an HTML
file, unless you ask it to start at the first message on screen. The export is drawn for reading and for
slides rather than copied from the screen.

- **With conversations side by side**, the dialog asks whether to export **This one**, the conversation
  you right-clicked, chosen to begin with, or **All N shown, side by side**, lined up in time as linked
  lanes are. Right-click outside a lane and all of them are chosen. Conversations that are not shown
  (the other eight of **4 of 12 conversations**) are not exported: select them, or step to them, first.
- **Once you have scrolled**, the dialog also asks how much to export: **All 214**, or **From the first
  one on screen (86)**, which leaves out the messages above it. With conversations side by side each one
  starts at its own first message on screen. **All** is chosen every time the dialog opens, whatever you
  exported last, and an export that starts partway says how many messages it left out.
- **PDF** opens the browser's print dialog: choose **Save as PDF** there. Pages are portrait for one
  conversation and landscape for several, a message is split across two pages only when it is longer than
  one, the conversation names repeat at the top of every page, and the text stays text, selectable and
  searchable.
- **PNG** is either **Slide-sized, 16:9**, images of 1920 × 1080 pixels or more, each ready to paste
  onto a slide, or **One tall image**. A conversation that does not fit one image is cut between
  messages into several, saved together as a `.zip`; a slide that is a few lines over shrinks slightly
  rather than leave one message for the next. A message taller than a slide shrinks to fit it, to half its
  size at the least. A longer one continues on the next image, cut between two of its lines. Pictures in
  messages are included, and on a slide a tall one is made smaller, so that it is not cut in two.
  **Transparent background** leaves the page out, so the bubbles sit on the slide's own background.
- **HTML** is one file that opens in any browser, with no script in it. The pictures in messages are
  inside it, so whoever you send it to sees them too.
- **Title with people, dates and counts**, on by default, opens the export with the conversation's name
  (the object's title when several are exported), its people, the days it covers, how many messages it
  holds, the highlight categories that occur in it, and what a reader should know: that it starts partway,
  that **Maximum messages** left messages out, or that faded messages are context. Leave it out for a slide
  that has a title of its own; the footer then still says when not every message is included.
- Every page and image ends with the date it was exported, and an image that is one of several says
  which, e.g. **2 of 5**.

The export takes the app's theme colours, a dark theme included, and draws highlights and categories
as the object does. Where the theme gives charts no background of their own, as Sense Classic does, the
page is white, or near-black when the theme's text is light. Day separators name the date itself, never
Today. A participant colour too pale to read as a name is darkened, or on a dark theme lightened. An
avatar from a site that does not allow it to be copied is drawn as initials, and so is one that would take
an HTML file past 400 MB. A picture in a message from such a site is a box with its description in a PNG.
An HTML file links to it, and shows it to whoever can reach that site. The corner says how many pictures
are missing or linked; a PDF has them all. The PDF and the PNG use the theme's font; the HTML file names it
but does not carry it, so a reader who does not have it sees their own system font.

Files are named after the object, the conversation when one is exported alone, and the day, e.g.
`Support chats - Order 1042 - 2026-11-18.pdf`. Nothing leaves the browser: the file is made there and
saved as a download. The corner says what was done, e.g. **Saved 120 messages as 4 images in a zip**,
or **The export did not work:** and why.

**Why not Sense's own export?** Qlik Sense's **Download as image** and **Download as PDF** draw the
object once, at one size, on the server: a long conversation is cut at the object's frame, and the PDF
is one page. They still work, and start where the reader is: at the first message on screen, shown whole,
or at the end for a reader who has scrolled there. With conversations side by side each one starts at its
own. So do **Download sheet as PDF** and a snapshot for a story; one saved in a story before 1.2.0 keeps
starting at the top. The pictures in the messages shown are in the file too, unless the server needs more
than two seconds to load them. **Export conversation…** makes the whole conversation, in the reader's
browser.

## Getting started

1. Download `chatbox-qs.zip` from the releases page.
2. Import it in the QMC (Extensions) or the Qlik Cloud management console.
3. Drop **Chatbox.qs** on a sheet and add the dimensions and measures above, in order.

## Development

```bash
npm install          # Node >= 24.15.0
npm test             # vitest
npm run lint
npm run pack:prod    # -> chatbox-qs.zip
```

`npm start` runs `nebula serve`, but note it does **not** render the property panel — `nebula serve`
ignores `ext.definition` entirely. Property-panel changes must be built and uploaded to a real Sense
server to be seen, which is why the panel's shape is unit-tested.

See [docs/GOTCHAS.md](docs/GOTCHAS.md) for the engine and toolchain traps this extension has already
hit, each of which produced silently wrong output rather than an error.

A change that a user would notice also gets a documentation draft in
[to-doc-site/](to-doc-site/), in the same commit as the change;
[to-doc-site/README.md](to-doc-site/README.md) says what counts and how to write one. The drafts
become pages of the [documentation site](https://chatboxqs.ptarmiganlabs.com); this file and the readme
inside the release archive ([release-config/readme-template.txt](release-config/readme-template.txt))
are documentation too — a draft does not excuse leaving either of them stale.

## Requirements

- Qlik Sense Enterprise on Windows. This is where Chatbox.qs is built and tested.
- **Qlik Cloud is untested.** The extension imports there the same way, but it has never been run on
  a Cloud tenant, where the content security policy, media paths and property panel all differ.
  Until [#13](https://github.com/ptarmiganlabs/chatbox.qs/issues/13) is done, treat Cloud as
  unsupported.
- Node 24.15.0+ to build

## Licence

MIT — see [LICENSE](LICENSE).
