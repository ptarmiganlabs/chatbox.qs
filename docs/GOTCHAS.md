# Gotchas

Traps this extension has already hit. Every one of them produced **silently wrong output rather than
an error**, which is what makes them expensive: the build passes, the package uploads, and the defect
only appears inside a running Sense client.

Each has a regression test. If you are tempted to "simplify" one of these, read the test first.

## 1. `qIsNull` is set on string-valued measures

A measure returning text — `Only([MsgText])`, which is how message bodies arrive — has a null
_numeric_ value, so the engine sets `qIsNull` on a cell whose `qText` is perfectly good.

Guarding on `qIsNull` blanked every message body while dimensions rendered fine.

**Rule:** read `qText` unconditionally. Qlik's own `sn-table` and `sn-pivot-table` contain **zero**
references to `qIsNull` in their entire source. `num()` still guards it, because a null number really
is null.

_See `src/qix/read-cell.js`._

## 2. Qlik timestamps are day serials, not epoch milliseconds

`Num(Min([SentAt]))` returns **46273.34** — days since 1899-12-30 — not `1788855124000`.

Comparing serial deltas (~0.0009) against a millisecond threshold (120000) meant time-based message
grouping could never fire. Nothing errored; the feature was simply inert.

**Rule:** everything time-related goes through `qlikTimeToEpochMs()`. It passes values above 1e11
through untouched, since no real day serial reaches that, and reads a value past the last Qlik date as
Unix seconds (entry 36). What it returns for a serial is a wall-clock time, not an instant (entry 32).

_See `src/chat/sanitize.js`._

## 3. The engine's `'-'` null sentinel is a valid relative URL

The engine returns `'-'` for a null value. `new URL('-', base)` resolves happily to `https://host/-`
with an allowed scheme, so a null avatar expression reached the DOM as `<img src="-">` — which
requested the hub page and permanently suppressed the initials fallback for that participant.

**Rule:** `'-'` is checked explicitly in `safeUrl()` and `attrText()`, not just empty strings.

## 4. Babel and Rollup can disagree about the build mode

`@babel/preset-react` derives its `development` flag from `BABEL_ENV || NODE_ENV`, defaulting to
`"development"` when neither is set. `@nebula.js/cli-build` defaults Rollup's mode to `"production"`.

Left alone, Babel emits `jsxDEV()` calls while Rollup bundles React's production dev-runtime stub,
where `jsxDEV` is `undefined`. The extension builds, packages and uploads cleanly, then throws
`jsxDEV is not a function` and renders nothing.

**Rule:** `NODE_ENV` is pinned to match `--mode` in both build scripts, and `scripts/post-build.mjs`
fails a production build if `jsxDEV` reaches the bundle.

## 5. A property-panel item materialises the path it binds to

Regardless of any `show` guard. An item bound to
`qHyperCubeDef.qDimensions.0.qAttributeExpressions.N.qExpression` **creates `qDimensions[0]`** when
the panel is built, and Sense renders that fieldless dimension as a red "Invalid dimension" the
instant the object is dropped on a sheet.

**Rule:** panel items bind to `chatbox.attrs.*`, and `src/qix/sync-attrs.js` reconciles them into the
cube once a real dimension exists. A unit test fails the build if any item binds to an absolute
`qHyperCubeDef.` path again.

## 6. A rejected panel section makes the WHOLE panel vanish

Silently, with nothing in the console. Splitting `uses: 'data'` into separate `uses: 'dimensions'`
and `uses: 'measures'` sections — documented classic-API syntax — produced no property panel at all.

**Rule:** `data` stays a single `{ uses: 'data' }` section, asserted by a test. Verify any new
`component` string against a shipped `sn-*` bundle before using it; nebula's own docs contain at
least two wrong ones (`button-group` should be `buttongroup`, and `theme.validateColor` does not
exist).

## 7. `nebula serve` does not render the property panel

It ignores `ext.definition` entirely and introspects raw properties by JavaScript type. Every panel
change needs a full `nebula sense` build and an upload to a real Sense server to be seen.

**Rule:** keep `src/ext/` a pure data structure and unit-test its shape — that is the only feedback
loop that costs less than a deploy.

## 8. Non-unique message ids merge messages silently

A straight hypercube emits one row per distinct combination of dimension values. Two messages
sharing a message id **and** an author collapse into one bubble with no warning. (Sharing only the id
is harmless — the author disambiguates the combination.)

**Rule:** the hidden `Count([MsgId])` integrity probe measure detects it and the extension renders a
warning banner. It is a data-model constraint the extension can detect but never fix.

## 9. The positional role fallback can hand one column to two roles

Roles bind by `cId`, with a positional fallback for columns that have none — an older object, or a
chart converted from another type, whose columns carry uids. The fallback used to look only at the
slot. Delete the Participant dimension and the thread column moves into its slot: it was bound as the
speaker **and** the thread, conversation ids rendered as names, and the not-configured state never
appeared.

**Rule:** bind by `cId` first, within the role's own axis. A positional slot may only supply a
column that no role has claimed and that carries no role `cId`. A column tagged for one role is never
reinterpreted as another.

_See `src/qix/column-map.js`._

## 10. One message can arrive as several rows, and the probe cannot see it

A straight hypercube emits one row per distinct combination of dimension values. Give a message a
dimension with several values for it — a recipient dimension on a group message, or a dimension no
role uses — and the message arrives once per value. `Count([MsgId])` is 1 on every one of those rows,
so the integrity probe stays quiet, and the bubble silently repeats.

**Rule:** rows sharing message-id element, author and thread collapse into one bubble, but only when
body and timestamp also agree — ids unique per chat but not globally would otherwise fold two
messages together and drop one. Never collapse a negative message-id element. Truncation compares
**rows** loaded with `qcy`, never bubbles. Views key on `message.key`, which stays unique when ids
repeat.

_See `src/chat/collapse.js`._

## 11. Counting a key field counts the linked table's rows

`Count([MsgId])` is the integrity probe, and it works while the message id lives in one table. Link
messages to a recipients table by that id and it becomes a key field — and counting a key field does
not count messages. On PTLAB, `Count(OrderID)` over a sales table linked to a three-rows-per-order
table returned **3000** against 1000 distinct orders, and 3 on every per-order row. The probe reported
every group message as merged.

**Rule:** the probe counts a field that exists only in the messages table, e.g. `Count([MsgText])`.
The From → To slot description says so.

## 12. Element numbers belong to a field, not to a person

`qElemNumber` is a value's index in its field's symbol table. Ada is element 0 in From and element 9
in To. Selecting her in the To field with her From element selects whoever holds element 0 there — no
error, just a different person.

**Rule:** people are matched across From and To by exact text, and every selection uses element
numbers read from the field being selected: participants carry From-field elements,
`conversation.recipientElems` carries To-field elements.

_See `src/chat/recipients.js` and `collectRecipientElems` in `src/chat/normalize.js`._

## 13. Null suppression off turns every silent linked value into a row

Null suppression is pinned off on every dimension, so that a message whose thread or recipient is
null still renders. The price: a value of a table linked to one of those dimensions that has **no**
message still becomes a row — a person nobody wrote to, a thread with nothing in it — with a null
message id, no text and a probe of 0. On PTLAB, a cube over 1000 orders returned 1035 rows; the extra
35 were exactly the employees with no orders. Each rendered as an empty bubble, and its person counted
as a participant, which silently switched two-sided layout off.

**Rule:** a row is dropped as a phantom only when its message-id element is negative **and** it has no
text **and** its probe is 0 or absent — a null id with text or a positive probe is a real, broken
message and is kept and reported. Phantoms still count as loaded rows, and are only reported when they
used up the row limit.

Null message ids sort **last** under every sort tried on Qlik Sense May 2026 — numeric and by expression,
ascending and descending — so the phantom rows are one block at the end of the cube. Reading the newest
rows (entry 31) read that block first: with as many phantom rows as the limit, an object showed no
message at all. When the newest rows are read and the cube has more rows than the limit, the block is
counted back from the last row read, with the same test (`phantomRowTest`), and the rows kept end before
it; the rows it displaced are read in one more call. Only when every row read is a phantom is the block
found by a scan of its own, over the message id, text and probe columns only, before reading again.
Skipped phantom rows are not counted as rows left out.

_See `isPhantomRecord` in `src/chat/collapse.js`, `src/qix/conversation-rows.js`. Guard:
`test/unit/conversation-rows.test.js`, `test/unit/scale.test.js`._

## 14. One failed select resets the whole selection session

stardust's `selections.select()` calls `resetMadeSelections()` whenever a call returns `false`, which
undoes every selection made in the session, not just the one that failed. And `selectHyperCubeValues`
with toggle on flips each listed value separately: toggling `[Ada, Bob]` while Ada is already
selected leaves just Bob.

**And it leaves the session open.** After the reset the object is still modal: a refused first click
leaves Sense's confirm bar over a selection that holds nothing, and a refused later one leaves every
lane header picked before it drawn green over a selection that no longer exists. A call that
**throws** is different — stardust resets nothing then, and the picks already made are still real.

**Rule:** a click that selects in two fields runs its steps in order and stops at the first `false`,
so they succeed or fail together. A single value toggles; a set replaces. Never send an empty value
list — the engine reads it as every value. A refusal ends the session (`selections.cancel()`), since
there is nothing left in it to confirm, and says why in the corner; a throw lets go only of a session
the same click opened.

_See `src/qix/selection.js`, `src/qix/object-selection.js`, which a click on a message and a click on
a lane header both run through. Guard: `test/unit/object-selection.test.js`._

## Highlighting, search and copying

Entries 15 to 25 are traps met building [Textview.qs](https://github.com/ptarmiganlabs/textview.qs),
whose highlight and matching code this extension now shares; they apply here the same way. The rest
were met here.

## 15. A selection in an unassociated field leaves the object's layout untouched

A highlight field in a data island, or any field not associated with the messages, can change what
should be highlighted without changing anything the object's cube computes. Where the engine then sends
no change for the object, nebula does not render, and the highlights silently stay as they were.
Textview.qs met this. On Qlik Sense May 2026 a chatbox object did get a change for a selection in a data
island, so a check on that server does not show the trap.

**Rule:** a companion session object holds the highlight counts and values, and the object loads the
highlights again on the companion's `changed` event.
_Guard: `test/unit/companion.test.js`, `test/unit/highlight-loader.test.js`._

## 16. `GetSelectedCount` answers null for a field that is not in the data model

Not 0: an expression that reads null as "nothing selected" turns a misspelt field name into a quiet
"select values to highlight them", forever.

**Rule:** count with `Alt(GetSelectedCount(field, …), -1)` and report -1 as a missing field.
_Guard: `test/unit/companion.test.js`, `test/unit/highlight-source.test.js`._

## 17. A dimension on a field that is not in the data model is dropped from the cube

The engine leaves the column out: `qSize.qcx` shrinks, rows keep coming without it, and the dropped
dimension's info carries an error (7000). Taking the first error in any dimension as the cube's error
throws away values that are fine.

**Rule:** judge the value column by its own error, check the category field with
`Alt(GetSelectedCount(field, True()), -1)`, and never present a missing category column as values
without categories. _Guard: `test/unit/highlight-source.test.js`._

## 18. A syntax error in an attribute expression is silent

Every cell's attribute answers `{"qNum": "NaN"}` and nothing in the layout reports an error: exactly
what a sound colour expression that returns null for every category looks like.

**Rule:** check the colour expression with the Doc's `CheckExpression`, which reports syntax errors and
fields that are not in the data model. _Guard: `test/unit/expression-check.test.js`._

## 19. `qHypercubeCardinal` ignores selections

It looks like the number of distinct values in a dimension, but with 1,335 of 20,017 values possible
it still said 20,017. A cube with a row per value and category needs another way to count values.

**Rule:** count the possible values with `GetPossibleCount(field)` in the companion.
_Guard: `test/unit/companion.test.js`._

## 20. A category field in a data island multiplies the rows

A category field not associated with the highlight field pairs every value with every category: 20,017
values and 7 categories made 140,119 rows.

**Rule:** read at most 20,000 value and category rows, stop paging once one value past the limit is
seen (`isEnough` in `fetchAllRows`), never keep a value with only some of its categories, and say that
the categories filled the rows. _Guard: `test/unit/highlight-source.test.js`,
`test/unit/paging.test.js`._

## 21. A field selection is not part of the object's selection mode

`useSelections()` selects only in the object's own hypercube, and the highlight and category fields are
not in it. A click on a highlight or a chip selects in the field with `Field.LowLevelSelect`, which
applies at once, refuses a locked field (it answers false), and can read an empty element list as every
value.

**Rule:** select by element number in the object's state, never with an empty list, and say when the
engine refuses. A selection a click on a message left pending is confirmed first, as a click elsewhere
in Sense would; on engine error 6003 (another object holds the selection mode) the modal state is ended
the way stardust ends it and the selection is tried once more. _Guard:
`test/unit/field-selection.test.js`._

## 22. The engine's field list leaves out hidden fields

A field dropdown fed by the field list can never offer a hidden field, and the list can come back
unreadable for reasons outside the extension.

**Rule:** a typed field name is bound to the same property as the dropdown, and a typed name the list
does not show stays the visible choice. _Guard: `test/unit/ext-definition.test.js`,
`test/unit/highlight-section.test.js`._

## 23. `toLowerCase()` can change a string's length

`'İ'.toLowerCase()` is two UTF-16 units. Matching on a lowercased copy and cutting the original at its
offsets marked the wrong characters after every such letter.

**Rule:** fold case one code point at a time and keep any character whose lowercase form has another
length (`foldCase`). _Guard: `test/unit/match/fold.test.js`._

## 24. Qlik Sense switches text selection off everywhere

The client sets `user-select: none` on every element, so message text could not be selected or copied
with the mouse. Switching it back on makes a drag that selects text end in a click on the bubble.

**Rule:** bodies, detail quotes and names set `user-select: text` under the root, category labels are
generated content with `user-select: none`, and a click that ends a text selection or lands on a link
does nothing to the message. _Guard: `test/guards/selectable-text.test.js`,
`test/unit/click-route.test.js`._

## 25. A flex item beside a long list shrinks to nothing

The bar above the conversation is a flex item in a column whose list takes all the room: without
`flex: none` a long conversation squeezes the legend to a sliver.

**Rule:** `.bar` is `flex: none`, and the legend scrolls past a few lines instead of growing.
_Guard: `test/guards/selectable-text.test.js`._

## 26. A markdown body's text is not its source

`**New** York` renders as "New York"; offsets into the source do not fit the rendered text, and a
rehype plugin sees raw HTML as `raw` nodes, which react-markdown only turns into text after the plugins
run. Counting in one text and drawing in another would put marks — and the value a click on one
selects — in the wrong place.

**Rule:** one walker turns a rendered tree into text, both when the conversation is matched and inside
react-markdown when a body is drawn, parsing with the same processor; the plugin draws nothing when its
text differs. `unified`, `remark-parse` and `remark-rehype` are declared at react-markdown's majors.
_Guard: `test/component/markdown-highlights.test.jsx`, `test/unit/markdown-deps.test.js`._

## 27. Rendering Loading for a reload unmounted the conversation

Every selection changes the layout, and the object rendered its Loading state until the new rows
arrived. That replaced the conversation component, so everything it held went with it: the list jumped
back to its first message after every click, and an open detail closed. Anything cached in the
component would have been lost on every selection too.

**Rule:** while newer rows load, the conversation that was shown stays mounted, marked as reloading;
the highlighter, the finder and the search query live in `src/index.js`, not in the component.
_Guard: `test/unit/reload-view.test.js`, `test/component/chatlog-reload.test.jsx`._

## 28. The virtualizer cannot say where the reader is

Returning the reader to their message after a selection ran into react-virtuoso five times:

- It keeps its pixel offset when the data changes and reports whatever message now sits at the top,
  before an effect can read where the reader was. The first version read the key in an effect, and so
  returned to the wrong message.
- Its range counts the rows it draws beyond the view (`increaseViewportBy`), so the first message of the
  range is one the reader cannot see. When a selection removed that message there was nothing to return
  to, and the list kept a pixel offset past the end of the shorter list.
- With day separators it holds the day's header at the top of the view, over the row behind it; a
  message scrolled to the top sits below the header.
- It draws a longer list's height in an update of its own, after the commit that brought the messages,
  so a scroll to a message further down than the old list reached stopped at the old end.
- Its `followOutput` option counts a list short enough to fit as scrolled to the bottom, so clearing a
  selection followed the returning messages to the last one.

While Loading replaced the list none of this came into play, and in jsdom none of it can be seen: the
first two were found on Qlik Sense, the rest in headless Chrome over 12,000 messages.

**Rule:** the reader's place is read while rendering the new messages, from the rows on screen below any
held day header; the return goes to that message, or to the nearest one still shown, in a layout effect
and once more after the commit; the list does not follow new rows to the bottom. _Guard:
`test/component/chatlog-reload.test.jsx`._

## 29. An image or PDF export draws the object without the engine

Sense exports by drawing the object again from a copy of its layout, on a server where the model has no
data calls: nebula's snapshot renderer hands the object a model with `getLayout`, `on` and `once` and
nothing else. A companion object cannot be created there, and the cube cannot be paged: every export of a
conversation whose rows were not all in the initial fetch — Newest first, lanes, more rows than the fetch
holds, or more columns than its width — drew nothing but _Could not load the conversation_ over
"model.getHyperCubeData is not a function".

**Rule:** a snapshot layout gets no highlights and no search box, rather than an engine call that
cannot succeed. The rows shown travel in the snapshot, as its cube's one data page and with the cube they
were read from (the widened one under Whole conversations); a snapshot render reads them from there and
never pages, sorts or widens. _Guard: `test/unit/highlight/highlight-result.test.js`,
`test/component/chatlog-search.test.jsx`, `test/unit/conversation-rows.test.js`._

## 30. The Clipboard API is refused on plain-HTTP Sense

Client-managed Sense is often served over plain HTTP, and there `navigator.clipboard.writeText` is
refused, so a copy from the context menu would silently copy nothing.

**Rule:** fall back to `execCommand('copy')` from a focused, hidden textarea, and say when neither
worked. _Guard: `test/unit/copy-text.test.js`, `test/unit/copy-conversation.test.js`._

## 31. Reading rows from the first one keeps the oldest messages

The cube is sorted oldest first, and the rows were read from row 0 up to **Maximum messages**. _Newest
first_ reverses the messages read, so a cube over the limit showed its oldest messages, newest first, as
if they were the latest. Conversations side by side ranked lanes by latest activity among those old rows
only. The banner said "Showing 5000 of 9000 messages", which was true, and nothing said which 5000.

**Rule:** _Newest first_ and lanes read the last rows (`readsFromEnd`, `fromEnd` in `fetchAllRows`),
reusing the rows that came with the layout only where they reach into them, and the area keeps every row
number absolute. `normalize` tells where the limit cut from where the rows read start: the bubble at a
cut may be missing recipients, first as well as last, unless the row at the cut is a phantom; and the
banner and the line above the lanes say whether the oldest or the newest rows were kept. Null message ids
sort last, so the newest rows would take in every phantom row: they are left out first (entry 13). _Guard:
`test/unit/paging.test.js`, `test/unit/normalize.test.js`, `test/unit/message-limit.test.js`,
`test/unit/scale.test.js`._

## 32. A Qlik timestamp has no time zone, but a `Date` reads one

`Num(Min([SentAt]))` for 23:30 on 8 September is **46273.979** wherever the data was recorded, and
`qlikTimeToEpochMs` makes it the milliseconds of 23:30 on 8 September _as if it were UTC_. The day
separators read those milliseconds with the local getters, so each reader saw the day it was in their own
zone: in Stockholm the message went under 9 September, and in New York a message at 00:30 on 9 September
went under the 8th. The copied transcript's date lines did the same. In UTC, where CI runs, local and UTC
getters agree, so nothing failed.

**Yesterday** was wrong on its own too: it was the day of the instant 24 hours before now, which is still
today in the last hour of the day the clocks go back, and two days back in the first hour after they go
forward.

**Rule:** a timestamp from a day serial is a wall-clock time. Read it with the UTC getters, and write it
with an `Intl.DateTimeFormat` that names `timeZone: 'UTC'` — one made without a time zone writes in the
zone it was made in. `wallClockOf` in `src/chat/grouping.js` is the one place a message's timestamp
becomes a day, for the separators, the rows side by side and the transcript alike; a timestamp that came
as Unix time is a real instant, marked `tsInstant` by `normalize`, and becomes the reader's wall clock
there. Today and Yesterday are the reader's wall clock and one wall-clock day before it. An export
is drawn again on the server, on a clock and in a time zone of its own, so the day labels take the
reader's wall clock rather than an instant, and a snapshot records it (`today`). A test of dates runs in
several zones (`inTimeZone` in `test/helpers/time-zones.js`), whatever zone the machine is in. The
JSON's `time` writes a wall-clock time with no zone and only an instant with a `Z` (schema 2; schema 1
wrote a `Z` on both).
_Guard: `test/unit/time-zones.test.js`, `test/unit/grouping.test.js`, `test/unit/snapshot.test.js`,
`test/unit/conversation-export.test.js`, `test/guards/wall-clock-dates.test.js`._

## 33. A metadata value typed with `=` reaches the layout as its result

The metadata items accept an expression, so Sense stores a value typed with a leading `=` — or built in the
expression editor, which adds one — as `{ qStringExpression: { qExpr: 'Only(ThreadId)' } }`, and puts
what it gives **for the whole object** in the layout. On Qlik Sense May 2026, `=Only(ThreadId)` in
Badge text reached the layout as `'-'`. The sync read the layout and copied `'-'` into the cube, where it
gives nothing for any message: no badge anywhere, and no error.

**Rule:** the sync reads `chatbox.attrs` from the object properties, where the formula is still whole
(`formulaOf` in `src/qix/sync-attrs.js`), never from the layout. The engine takes an attribute expression
with or without a leading `=`. _Guard: `test/unit/sync-attrs.test.js`._

## 34. Clearing a panel field leaves an empty string behind

The sync never lets an empty panel wipe expressions set outside it, through the API or an import. It took
a bag of blanks for such a panel, but on Qlik Sense May 2026 clearing a field stores `''` and keeps the
key, so clearing the only field filled in left its expression in the cube, on every message.

A panel that was never typed into has no `chatbox.attrs` at all: not when its section opens, and not when
other settings are saved through the panel.

**Rule:** only a bag with no value in it, not even `''`, is a panel never filled in (`isBagUnset` in
`src/qix/sync-attrs.js`). A bag of blanks is a panel that was emptied, and its blanks are written. A cleared
timestamp takes its sort with it (entry 37).
_Guard: `test/unit/sync-attrs.test.js`._

## 35. Qlik's true is -1

A comparison such as `Only([Direction]) = 'outbound'` gives **-1** where it holds and 0 where it does not.
**Own message (1/0)** took only 1 as the right side, so every match was ignored while every 0 still
pinned its message left.

**Rule:** `ownMessageHint` in `src/chat/sanitize.js` reads 1 and -1 as the right side, 0 as the left and
anything else as no hint, before a message's rows are collapsed, so the rows agree whichever way they say
true. _Guard: `test/unit/sanitize.test.js`, `test/unit/normalize.test.js`._

## 36. Unix time in seconds is not a Qlik date

`qlikTimeToEpochMs` took any value below 1e11 for a day serial. Unix time in seconds, 1,788,855,124 for
8 September 2026, then lands millions of years out, past what a `Date` can hold: every day separator read
"NaN-NaN-NaN", and **Copy conversation as JSON** threw in `toISOString`.

**Rule:** Qlik dates end on 31 December 9999, day serial 2,958,465, so a larger value is Unix time:
seconds below 1e11, milliseconds from there (`isUnixTime`), and a real instant either way. A result no
`Date` can hold is no timestamp. _Guard: `test/unit/sanitize.test.js`, `test/unit/time-zones.test.js`,
`test/unit/conversation-export.test.js`._

## 37. Messages followed the Message ID, not the time

A straight cube lists rows in its sort order, and the conversation reads that order as time: Oldest first
from the first row, Newest first and lanes from the last. The Message ID was only ever sorted numerically,
which is time order only while ids rise with time. On a 0.4.0 server whose ids did not, Newest first showed
Feb 3, Feb 5, Feb 3 from the top, and "the newest 1,000" were only the highest ids. Test data numbered in
time order never shows it: on the lab, ChatBig's ids rise with its timestamps for all 12,000 rows.

The sort then outlived its timestamp. Without a timestamp the sync left the sort alone, since it may have
been set outside the panel, so clearing the field kept the messages in the order of an expression that no
setting showed any more. And in a session that had sorted the object itself, saving another sort changed
nothing on screen: a soft patch lies over the saved value until the session ends, whatever is saved under it.

**Rule:** with a timestamp expression on the message id, the message id sorts by it, earliest first, in one
criteria entry with the numeric sort, where the engine applies the expression first and the id only breaks
ties (checked on the engine). The engine sorts, so the message limit keeps the newest messages, not the
highest ids; a sort in the browser could only reorder rows the limit had already chosen. In edit mode
`syncAttributeExpressions` saves the sort. Elsewhere `createTimeOrder` in `src/qix/time-order.js` applies
it as a soft patch — session only, and allowed without edit rights, so a published app is sorted for every
reader — once per object, before any row is read, and never in a snapshot.

When the timestamp goes, the sort goes back to the id's number: where the dimension still carries the
timestamp it sorts by, and where the panel's field was cleared (entry 34) and the sort is of the kind the sync
saves, which is what earlier builds left behind. Any other sort is left alone. Where the layout has
`qHasSoftPatches`, the sync patches the sort softly as well as saving it (both checked on the engine). _Guard:
`test/unit/time-order.test.js`, `test/unit/sync-attrs.test.js`._

## 38. One custom property was the font family and the font size at once

`themeVars` set `--cqs-font` to the theme's font family, and each density class set it to a font size.
`.root` read it as both, so `font-family: 13px` was invalid at computed-value time and the themed
family had never applied — silently, because the declaration is simply dropped and the family then
inherits from the Sense client, which looks right.

**Rule:** `--cqs-font-family` and `--cqs-font-size` are separate, with `--cqs-read-size` over the
second for the reader's own pick. _Guard: `test/unit/theme-vars.test.js`,
`test/component/chatlog-toolbar.test.jsx`._

## 39. A key that steps one thing while something is typed and another thing otherwise

The step buttons, F3 and Ctrl+G used to go through the search matches while a query was typed and the
highlights otherwise. One key, two meanings, decided by a box the reader may not have been looking at —
and a single current stop, so stepping the highlights lost the reader's place among the matches.

**Rule:** two groups, each with its own buttons, counter and place, and keys that never cross: F3 and
Ctrl+G for the find box, Alt with an arrow for the keywords. A place is dropped by comparing the stops
it was found among **by identity**, which both finders already keep stable while nothing has changed,
so no path has to invalidate anything by hand. Only the group stepped to last is outlined.
_Guard: `test/component/chatlog-stepping.test.jsx`, `test/component/chatlog-search.test.jsx`._

## 40. Alt and an arrow is still an arrow to the list

The list moves focus on a plain arrow. Adding Alt+Arrow for the keywords meant one press both stepped
to a keyword and moved focus to the next message, which then scrolled away from the keyword.

**Rule:** the list's key handler returns at once for a press the root will read as a keyword step.
_Guard: `test/component/chatlog-stepping.test.jsx`._

## 41. A cube in an alternate state is the only way to re-read someone else's expression

Selecting a participant narrows a conversation to that person's own lines. Widening it back to the
whole exchange means evaluating the cube under a different selection, and the message body is the
user's own measure — `Only([MsgText])` — into which no set expression can be injected without parsing
it. Measured on Qlik Sense May 2026, against the scratch app:

- `Doc.AddSessionAlternateState` succeeds at runtime and the state is **not** in `qStateNames`, so the
  client's selection bar never shows it and nothing is written to the app.
- A cube whose `qHyperCubeDef.qStateName` names that state honours the state's own selections and
  ignores the default state's: with `Author = Priya` selected, the same cube answered 2 rows in `$`
  and 14 in the state.
- `{$}` and `{$<[Author]=>}` read from inside the state see the real selection, so the gate below can
  be written at all.
- A **soft patch** of `/qHyperCubeDef/qStateName` applies for the session only:
  `getEffectiveProperties` reports it, `getProperties` never does, and removing the patch restores the
  object exactly.

**Rule:** the mode is a session alternate state plus a soft patch, and never a saved property.

## 42. Selecting in an alternate state still pushes an undo step

The obvious way to bound the state's cube to the conversations in scope is to select them in the
state. It works, and the default state's selection object is untouched — but `qBackCount` went from 2
to 3. Sense's back button would then undo the object's own bookkeeping: the reader presses back, their
own selection does not change, the object re-applies, and they can never step past it.

**Rule:** nothing is ever selected in the state. The cube is bounded by a null-suppressed calculated
dimension appended to it, which the engine drops the out-of-scope rows by:

```
=Aggr(If(Count({$<[Author]=>} [MsgId]) > 0
     and (IsNull(Only([ThreadId]))
          or Count({1<[ThreadId] = P({$} [ThreadId])>} [MsgId]) > 0), 1), [MsgId])
```

Appended rather than put in place of the message id, because a calculated dimension's `qElemNumber` is
the Aggr's own index and every selection by element number would then be wrong. Measured on the
12,000-row fixture: first page 143 ms against 93 ms for the strict cube, and paging no slower. The
widened cube can be far larger than the strict one — 4,000 rows became 12,000 — so **Maximum messages**
bites sooner, which the existing banner already reports.

## 43. A selection in a field the object's data does not reach changes nothing, and says nothing

Reported as "selecting an author does nothing in From → To". Reproduced against the scratch app, and
it is not a bug in the model: the From → To objects are built on `FtFrom` / `FtTo` and the field
selected was `Author`, which belongs to the unrelated `Chat` table. Selecting `Author` left both
objects at 17 rows; selecting `FtFrom` took them to 8. Both objects resolve their roles correctly from
their cIds, so neither the missing-recipient screen nor the positional fallback was involved.

**Rule:** this is GOTCHAS 15 seen from the reader's side. Nothing in the object says a selection could
not reach it, and nothing can: the object is not told. Worth a diagnostic one day, not a fix.

## 44. A soft patch is session-only until the property panel reads it back

A soft patch is not saved — but in edit mode the property panel round-trips the **effective**
properties into the stored ones, and whatever was patched is then written with the object. Seen on
Qlik Sense May 2026: the whole-conversations gate dimension ended up in a saved object's
`qHyperCubeDef.qDimensions` with `qStateName` left empty, so the object was no longer widened and
carried a dimension nobody had added.

Which the positional role fallback then bound, because the gate carries no _role_ cId: it became the
object's Recipient, and every message grew a recipient of "1". The conversation flickered as the panel
and the patch wrote over each other, and went on looking widened — the toggle pressed, the summary
counting conversations — while showing the strict rows.

**Rule:** the object's own cube is never patched at all. The widened cube is a **session object**
holding a copy of it, which the panel cannot reach and nothing can save. The role fallback skips the
gate's cId outright, and an object that already carries one from 0.6.0 is repaired the next time it is
edited. _Guard: `test/unit/column-map.test.js`, `test/unit/whole-conversations.test.js`._

## 45. A patched cube takes the object's selections into the alternate state with it

The second half of the same mistake, and the reason the copy is not optional. While the object's own
cube was patched into the alternate state, everything that selected through the object selected
_there_: a click on a lane header narrowed the conversation and left the app untouched — no green bar,
nothing in the field, nothing for anyone else on the sheet. `stateNameOf(layout)` was reading the
state the object had been patched into rather than the one it belongs to.

**Rule:** the object's cube stays in the default state and the widened copy lives beside it, so
`useSelections` keeps working as it always has. A lane header selects through the object's selection
mode like a filter pane — several picked, then confirmed together — rather than applying at once.
_Guard: `test/unit/selection.test.js`, `test/component/chatlog-lane-controls.test.jsx`._

## 46. A widened cube is not the object, so the modal state does not freeze it

Nebula freezes the object's own layout while it is in the modal selection state, so a chart does not
redraw from under the pointer as values are picked. The widened cube is a different object and is not
frozen: picking one lane header took the other lanes off the board before a second could be picked,
and the confirm tick had nothing left to confirm but the first.

**Rule:** the board waits with the rest of the object. The widened cube's `changed` event is held
while `selections.isActive()`, and the layout is read again once the selection is confirmed or
cancelled. The headers picked so far are drawn as Sense draws a picked value, since a board that waits
would otherwise show no sign of what has been chosen.

## 47. State the object holds itself renders nothing unless the effect depends on it

The object renders from one big effect, and nebula re-runs it only when something in its dependency
list changes. State the object holds itself — the reader's whole-conversations choice, the window of
conversations, which lane headers are picked — changes nothing the engine reports. Left out of that
list, the toggle in the bar did nothing whatever, while the same setting worked from the property
panel: that writes the properties, and the layout change re-ran the effect for its own reasons.

**Rule:** every `useState` value in `src/index.js` is a dependency of the render effect.
_Guard: `test/guards/render-deps.test.js`, which reads the list out of the source._

## 48. An `Aggr` set expression does not choose which groups are iterated

The gate is an `Aggr` over every message id, which weighs the whole table however narrow the
selection is. The obvious cure — `Aggr({1<[ThreadId] = P({$} [ThreadId])>} …, [MsgId])`, so only the
message ids of the conversations in scope are walked — does not work: measured on Qlik Sense May 2026,
the set changed what was counted inside and left the groups alone, so every message id was still
iterated and the gate let them all through. 35 rows came back where 8 were right.

**Rule:** the conversation test belongs inside the `If`, where it was, and the cost is documented
rather than optimised away. Skipping the widening while nothing was selected looked free — the
widened cube holds exactly what the object's own does then — and cost about 80 ms on a
12,000-message app. It was removed again; see GOTCHAS 53 for why. _Guard:
`test/unit/context-gate.test.js`._

## 49. Making the widened cube is as disruptive as letting it answer

The board was held still while a selection session was open, by stalling the widened cube's `changed`
event. That covered a cube that already existed. It did not cover the cube being **made**: once the
object stopped widening while nothing was selected, picking the first lane header became the very
selection that brought the cube into being, and building it there took the other headers off the
board before a second could be picked.

**Rule:** no part of the widened cube's life — created, replaced or released — happens while
`selections.isActive()`. The stall is remembered and the whole decision is taken again once the
session is confirmed or cancelled.

## 50. A session object outlives the component that made it

Nothing released the widened cube when the object left the sheet, and nothing removed its `changed`
listener, so a reader browsing sheets left a hypercube over the whole message table resident per
object for the rest of the session — each with a listener still calling `getLayout()` against a
component that no longer rendered.

**Rule:** the widened cube is released, and its listener removed, from an effect of its own keyed on
the app handle. Session objects die with the session, which is exactly why a leak inside one is easy
to miss: nothing ever fails, the engine simply holds more than it needs to.

## 51. A button without a tabIndex is a tab stop on every row that draws it

The guard asserted the conversation exposed one `[tabindex="0"]`, and passed while the **Details**
button — which carried no `tabIndex` at all — was a tab stop on every rendered row. A selector for
`[tabindex="0"]` cannot see an implicit stop, so the invariant it was written to protect had been
quietly broken for as long as that button existed.

Links in the text, and code that is too wide for its message, stayed stops on every row for longer: the
guard's messages had neither. The browser makes these itself. A link is one, and in Chrome so is
anything that scrolls and holds nothing else to tab to. Safari makes none of such code, so there no key
could scroll it.

**Rule:** everything inside a message that takes the focus roves with it: Details, the copy button, the
links and the code that scrolls, so what the conversation costs to tab past does not grow with it. What
scrolls outside the messages, the legend and the details, says itself whether it is a stop. The guard
counts implicit stops too and compares a five-message conversation with a fifty-message one, rather than
asserting a number. An exported page leaves its links to the browser. _Guard:
`test/component/chatlog.test.jsx`, `test/component/chatlog-lanes-free.test.jsx`, "links and code in the
messages" in `test/component/chatlog-keyboard.test.jsx`, `test/component/bubble-body.test.jsx`._

## 52. The engine says "the state is already there" only in a parameter

`AddSessionAlternateState` with a name that already exists is refused with **code 8**, the generic
message **"Invalid parameters"**, and the one thing that says what went wrong in the `parameter`
field: **"Used state name"**. Measured on Qlik Sense May 2026. There is no dedicated error code, so a
caller testing `code` or `message` for the word "already" finds nothing.

That mattered because a session alternate state belongs to the **engine session**, which outlives the
component that asked for it: nebula remounts a supernova for its own reasons, and the state is still
there when it does. The second ask was read as a refusal, no widened cube was built, and the whole
mode silently did nothing — while the rejection reached the reader as Qlik Sense's own error dialog,
caught promise or not.

Worse, a cube whose `qStateName` names a state that does **not** exist is accepted without error. So
guessing wrong in the other direction is silent too: no exception, just a cube read in a state nobody
made.

The engine session outlives the **page** as well. Remembering the ask outside any component covered
the remount and not the reload: the memory went with the page, the state stayed, and loading the same
sheet again showed the dialog. Measured on 2026-12-18, against states made and removed by hand:

- `GetAppLayout` does not list session states in `qStateNames`, so it cannot tell.
- The silence about an unknown state is what can. An object with that `qStateName` is evaluated in the
  default state, and `=StateName()` inside it answers `$`; where the state exists it answers the name.
  The same holds after a reload, after `RemoveSessionAlternateState`, and for a name that differs only
  in case. Creating, reading and destroying such an object took about 70 ms on the lab.

**Rule:** look before asking, with a session object that reads `=StateName()` in the state. Ask once
per browsing context, remembered outside any component, with a second ask joining one still under way,
and read a refusal by code 8 together with a parameter naming the state. Made and emptied are remembered **apart**: a state
that was created and could not be emptied must not be created again — that provokes this very
refusal — but it must be emptied again. A mode that was asked for and did not happen says so in a
notice, rather than leaving the toggle pressed over a conversation that never widened. What to do
when the memo is wrong is GOTCHAS 55. _Guard: `test/unit/whole-conversations.test.js`._

## 53. An optimisation that breaks an invariant is not an optimisation

Not widening while nothing was selected saved an `Aggr` over every message in the app — about 80 ms
on the 12,000-message fixture — and broke the invariant everything else rested on: **choosing the
mode means the widened cube exists**.

Two defects came out of that one hole, a day apart. The first lane header picked was itself the
selection that brought the cube into being, so it was built mid-pick and took the other headers off
the board before a second could be picked — the very defect the stall had been added to fix. And
whether the mode engaged at all came to depend on reading the current selection state out of a
layout: with the setting on and an author selected, the object did not widen on load, while flipping
the setting made it widen at once.

**Rule:** the cube exists whenever the mode is chosen, full stop. The stall then has one narrow job —
holding the board still while a selection session is open — because the cube it is protecting is
always already there. An optimisation is welcome back only where it cannot decide whether the feature
happens.

## 54. A new session alternate state is born holding the current selections

`AddSessionAlternateState` copies the default state's selections as they stand at the moment it is
created. The documentation mentions a `qSourceStateName` for copying from an existing state and says
nothing about what happens without one; measured on Qlik Sense May 2026, without one it copies the
default state.

That is the opposite of what the widened cube needs, and it hid behind the order of two steps. The
spike that designed this feature created the state **first** and selected afterwards, so the state
was empty and everything measured correctly. A reader does it the other way round: they select, see
too little, and then ask for whole conversations — and the state is born carrying their selection, so
the widened cube is an exact copy of the strict one. The mode engaged, the cube was created, the
summary changed its wording, and not one extra message appeared.

**Rule:** the state is emptied with `ClearAll(true, stateName)` as soon as it exists, including a
state an earlier mount left behind, whose selections nobody can know. **Locked selections included:**
`qLockedAlso` false is the obvious reading — do not touch what the reader locked — and it is the wrong
one here. Nothing is ever selected in this state, so no lock inside it can be the reader's; one
inherited from the default state would quietly keep its field narrowing, which is this gotcha's own
symptom with no way to see it. That costs one undo step per state per page load — not per selection,
which is what GOTCHAS 42 ruled out. Emptying it is not optional: a cube read in a state holding the
reader's own selections is the strict conversation wearing the widened one's clothes, and the summary
then claims context that is not there. Where the state cannot be emptied the object does not widen at
all. _Guard: `test/unit/whole-conversations.test.js`._

## 55. A memo of what the engine holds outlives the engine

Asking for the session alternate state once per browsing context (GOTCHAS 52) means remembering it
outside any component — and that memo then outlives the thing it describes. Session states belong to
the **engine session**, and a session that is replaced takes them with it: a dropped websocket after
a laptop sleeps, resumed into a new session without the page reloading. The memo still names the
state, so nothing is created, and a cube whose `qStateName` names a state nobody made is accepted
without error (GOTCHAS 52 again) — so whole conversations is dead for the rest of the page's life,
with nothing failing anywhere a reader could see it.

**Rule:** the memo is forgotten wherever the engine contradicts it. A refusal of
`CreateSessionObject` is the signal — not a refusal of our own, which is a decision taken locally
with the state still there and still empty — and the object's own remembered state name is dropped
with it, so the next ask makes and empties the state again. One extra pair of calls on a path that
has already failed is the whole price of being able to recover at all. _Guard:
`test/unit/whole-conversations.test.js`._

## 56. nebula reports selecting as allowed in edit mode

`useInteractionState().select` is true while the sheet is being edited, and in an image or PDF export,
whose server allows every interaction. Gated on it alone, a click on a message in edit mode selected
its author on Qlik Sense May 2026, where a click on a native chart only picks the object for editing.
Highlight, legend-chip and lane-header clicks each carried their own copy of the fuller test; the
message click, the oldest of them, never had it.

**Rule:** every click that selects — on a message, a highlight, a legend chip or a lane header — goes
through `clicksMaySelect` in `src/qix/selection.js`: not a snapshot, not inactive, selecting allowed,
and not in edit mode. A message whose click selects nothing shows no pointer and no button role, and
neither does its avatar. Opening a message's details selects nothing, and stays possible. _Guard:
`test/unit/selection.test.js`, `test/component/chatlog.test.jsx`,
`test/component/render-message.test.jsx`._

## 57. GetProperties leaves out a q-property whose value is the default

An attribute expression with nothing in it comes back from the engine as `{ "qAttribute": true, "id":
"avatar" }` — no `qExpression` key at all, while `"subtitle": ""` in the very same properties survives. So
it is the engine dropping a default-valued **q**-property, not the transport dropping empty strings.

`buildAttributeExpressions` emits `qExpression: ''` for an unset slot, so the sync's no-op guard compared
`undefined === ''` and never held for a real object. **There is no state the write can reach where it does
hold.** Checked on the lab, object `AaesP`: a 0.5.1 build had written that object in edit mode — its saved
`qSortCriterias` carry the time-order sort, which only that write puts there — and its six empty slots
still read back with no `qExpression`. The write sent `''` for each of them and the engine omitted them
again on the way out.

So the sync wrote on every layout change in edit mode rather than once: each write a full properties object
read moments earlier, which undoes a panel edit made in between — the further away the server, the wider
that window. And if the engine answers a write that changed nothing with a change notification, that write
brings the next layout, which brings the next write, with a data re-fetch each time round. The writes are
confirmed; the notification closing them into a loop has not been watched in a client.

**Rule:** an equality check against a definition built in the browser normalises both sides — a missing
q-property and its default value are one state (`expressionOf` in `src/qix/sync-attrs.js`). And the sync
patches the two paths it owns rather than writing the whole properties object back, so what it does not own
cannot be clobbered by it. _Guard: `test/unit/sync-attrs.test.js`._

## 58. nebula reads only its own options from `nebula.config.cjs`

`nebula build --config nebula.config.cjs` reads the file's `build` section as its command-line
options (`require(configPath).build`, in `@nebula.js/cli-build`'s `lib/init-config.js`). A key it
does not know stays in the parsed options and is never read: no error, and no warning. The file had
two such keys from the first commit. `replacement` held the build tokens, but nebula's option is
called `replacementStrings`. `rollup(config)` added Rollup's replace plugin to the pipeline, but
nebula 7.4 calls no such hook. So Rollup replaced no token, in any build: after `nebula build`, all
four were still in both bundles in `dist/`. The extension worked only because
`scripts/post-build.mjs` replaced them in the built files afterwards, rewriting three of the four
`.js` files on every build, while its header said that Rollup handled most of them and that it only
caught the entry file `nebula sense` writes. That file holds no token: it is one `define()` of the
bundle.

It cost two things that nothing reported. The debug output that `src/util/logger.js` says is
compiled out of production builds was in every production bundle, switched off only at run time:
to terser, `__BUILD_TYPE__` was an unknown global, so `isDev` could not be folded. And
`nebula serve` looks for `nebula.config.js`, so `npm start` built with no options at all, and its
bundle stopped at `ReferenceError: __PACKAGE_VERSION__ is not defined` the moment it loaded. The
same two keys were in the other .qs extensions' copies of the file; network.qs found them on
2026-11-13 (its GOTCHAS #83).

**Rule:** `nebula.config.cjs` sets only options that nebula reads, and gives nebula the tokens as
`replacementStrings` (`scripts/build-tokens.cjs`). Every script that runs `nebula build` or
`nebula serve` names the file with `--config`. `scripts/post-build.mjs` fails the build if a token
is left in a bundle, and replaces nothing, so a replacement that stops working shows at once; it
fails, too, when `dist/` holds no bundle to check. _Guard: `test/guards/nebula-config.test.js`,
which fails on a `build` key that nebula does not read, on a script that runs nebula without the
file, when the replace plugin of nebula's own Rollup configuration leaves a token, and when the
lists of token names and the names the source reads disagree; and the post-build step on every
build._

## 59. Sense's theme fonts are in no stylesheet, and a frame off screen loads none

An export is drawn in a frame of its own, and a PNG is an SVG image that loads nothing from the
network, so the theme's font has to be found and handed over: to the frame by address, to the image
as a data URL. The obvious place to find it is the page's `@font-face` rules. On Qlik Sense
(client 8.646, 2026-11-18) they hold two icon fonts and nothing else: **Source Sans Pro** and
**QlikView Sans** are registered from script, through the `FontFace` API, and a `FontFace` does not say
where its file came from. Reading the stylesheets found nothing, and every export fell back to the
reader's system font without a word.

The files are still among the page's loaded resources, named after the family and weight:
`…/fonts/SourceSansPro-SemiBold.woff`, `…/fonts/qlikview-sans-bold.woff`. So a family without a rule
is looked for there, its weight and style read from the file name, `semibold` before `bold`.

Second, a frame placed off screen had asked for **none** of those faces by the time the export
printed: all four were `unloaded` when `print()` was called, `document.fonts.ready` having resolved
at once because nothing was pending. A print then takes whatever font the browser picks.

**Rule:** find the theme's font by `@font-face` rule first and by loaded file name second
(`themeFontFaces` in `src/export/export-assets.js`), and load every face the frame carries
explicitly before printing or measuring (`settle` in `src/export/export-frame.js`). _Guard:
`test/unit/export-assets.test.js`, with Sense's own file names._

## 60. A release can be built from the commit before it

The release job builds the assets of a release created in the same run. release-please does not
read the commit the run started on: it asks GitHub about `main` as it is at that moment. On
2026-11-18, #117 was merged and its run started; while it ran, the release pull request #118 was
merged too. #117's run found #118 merged, created the 1.0.0 release with its tag on #118's merge
commit, and built the assets from its own commit, the one before the version bump. The zip carried
all of 1.0.0's code, stamped 0.6.5 in its `.qext`, its About section and its SBOM. #118's own run then
found the release already made and skipped the build. Nothing failed.

**Rule:** the release job checks out the release tag, never the run's commit, and fails when
`package.json` there is not the version being released. _Guard: the "Check the version being built is
the one being released" step in `.github/workflows/ci.yaml`. The 1.0.0 assets were rebuilt from the
tag and replaced by hand._

## 61. The cell cap is per call, so pages can be fetched side by side

The paging code fetched one page after another, because its first comment said that "a Promise.all of
several pages breaches the cap". That holds for several pages in **one** call: the 10,000 cells of
`GetHyperCubeData` are counted across every page in the call (engine error 7009). It does not hold for
separate calls. Measured on Qlik Sense May 2026 against the ChatBig fixture, 12,000 rows of a
five-column cube with eight attribute expressions, six calls of 2,000 rows in flight at once were all
accepted, and took **440 ms** against **715 ms** one after another; 5,000 rows read from the end took
203 against 282 ms. A call's time follows what it carries — 6.65 MB of JSON for those 12,000 rows — so
overlapping the transfer of one page with the engine's work on the next is where the time comes from.

Fetched one after another, the pages were most of what a selection cost: for a _Newest first_ object at
5,000 of 12,000 rows, 362 of 685 ms, against 17 ms for everything the browser did once the last page
was in.

In place, on the "chatbox.qs message limit" sheet, where two objects share the connection, the median
wait for a selection fell from about 440 to 303 ms for the _Newest first_ object and from 481 to 322 ms
for the _Oldest first_ one on clearing it. The gain is smaller than in isolation because the two
objects' pages now compete for the same connection: a small call queues behind another object's large
ones, as the phantom-row scan of entry 13 did, waiting about 140 ms for 300 cells; it now runs only when
every row read is a phantom.

**Rule:** `fetchAllRows` plans every page up front and keeps up to `MAX_CALLS_IN_FLIGHT` of them out at
once, each within the cap, and puts the rows together in cube order only once all are back. A run
superseded while calls are out keeps nothing they bring, a short page ends the rows, and a failed call
fails the fetch and stops further calls. Categorised highlight values, which ask before every call
whether more rows are needed, still fetch one page at a time; other highlight values are paged side by
side too. _Guard: `test/unit/paging.test.js`, "several
pages in flight"._

## 62. An empty attribute expression is still sent with every row

Every build up to 1.0.0 put all eight metadata slots on the message-id dimension, empty or not, because
the panel was once going to bind to them. It binds to `chatbox.attrs` instead (entry 5), and the empty
slots stayed behind. The engine evaluates and sends them anyway: on the ChatBig fixture, with three of
the eight set, a row took 550 bytes with the empty five and 490 without, and a call of 2,000 rows 126
against 113 ms. With none at all a row took 312 bytes. Attribute expressions cost nothing against the
cell cap; they cost what they carry.

Measured on a session object, Qlik Sense May 2026: an empty slot comes back in each row as
`{"qNum":"NaN"}`, a dimension with no slots carries no `qAttrExps` at all, and an empty array reads
back from GetProperties as `[]`.

**Rule:** the sync copies onto the dimension only the slots that hold an expression, and a new
message-id dimension starts with none. The values are read by id (`buildAttrMap`), so a slot that is
not there reads as one with nothing in it. The sync's guard treats a missing array as an empty one: the
session object kept the key, but entry 57 found a saved object leaving out a default-valued
`qExpression`, and read as drift a missing array would write on every layout change. An object saved
by an earlier build is written once more the next time it is edited, and then holds — unless its
expressions were set outside the panel, which the sync never rewrites, so its empty slots stay. _Guard:
`test/unit/sync-attrs.test.js`, `test/unit/data-targets.test.js`._

## 63. Sense's own export cannot be scrolled, so it has to be told where the reader was

Sense photographs a new drawing of the object (entry 29), and nobody has scrolled that one. So its image
and PDF exports always showed the top of the conversation, wherever the reader was. The snapshot had
carried a place since 0.3.0, `firstVisibleIndex`, and nothing came of it: it went to the virtualizer as
the item to start at, and an export draws every message without the virtualizer.

Two things stood in the way of simply using it. It is the first message the virtualizer _draws_, which
lies out of view above the first one on screen (entry 28). And every snapshot in a saved story holds it.
They have always been drawn from the top, and would have changed without anyone touching them.

**Rule:** the place has a key of its own in the snapshot, `chatboxPlace`, which older snapshots lack: for
each list shown, the key of the message at the top, read off the screen, and whether the list was scrolled
to its end. Leave `firstVisibleIndex` without a meaning.

- **It is a message, not a number of pixels.** The picture is drawn at a size of its own: a custom image
  size, a PDF fitted to the page, a story resized by hand.
- **The list is laid out from there, not scrolled there** (`.listPartway`). The messages from the place on
  have their own height; the ones above get what is left, and are cut at their top. A scroll position set
  once is a number of pixels again, wrong as soon as the size changes or a font arrives. Laid out, the
  place holds, a message cut on screen is whole in the picture, and the end of a conversation fills the
  picture instead of leaving it half empty.
- **At the very end the picture ends with the last message** instead of starting with the first one on
  screen. That one is seldom whole there, so starting with it would cut the last one.
- **The day at the top is the real heading, stuck there**, over the end of the message above it, as on
  screen. A copy that is not drawn keeps the height of one heading for it. What it covers is not in the
  file either: the PDF Sense makes holds one picture per object and no text (May 2026).

jsdom lays nothing out, so the tests hold the record, the order of the rows and the styles, but not the
picture. Look at real ones before changing those styles: at the object's size, taller and smaller, partway
down and at the end, on screen and printed. _Guard: `test/unit/snapshot.test.js`, "where the reader was, in
a snapshot"; `test/component/conversation-list.test.jsx`; `test/component/export-from-place.test.jsx`,
"Sense's own export, from the reader's place"._

## 64. A theme's background can be see-through, and only the page shows what is behind it

`theme.getStyle('', '', 'backgroundColor')` answers what the theme wrote. In Sense Classic, which comes
with Sense, that is `transparent`: the white you see there is the sheet's. nebula's own themes, which the
development page uses, answer the same.

We gave that colour to everything we painted. So in Sense Classic the messages showed through the day
heading they scroll under, through the details and the export dialog opened over them, and through the
notices (#153). A PNG had no background, whether **Transparent background** was ticked or not. The details
had been like that since 0.2.0: jsdom draws nothing, so no test could show it.

Light or dark went wrong with it. `luminance` cannot read `transparent` and takes it for white, so a theme
with light text got it on light bubbles. A theme that writes a faint shadow, `rgba(0, 0, 0, 0.05)`, was
taken for black.

A theme does not say what lies behind an object: Qlik documents a background for charts and none for the
sheet. It does say the text's colour, and that was chosen to be read there. So our first repair put white
behind a dark text and near-black behind a light one, which is right on a white sheet. But **a sheet can
have a colour of its own**, and there every day was a white band across the conversation. We had taken the
white in Sense Classic for a frame that Sense draws behind every object. In that theme only the single page
(`/single/`) has such a frame. In the client, the object lies on the sheet itself.

**Rule:** there are two properties, and which one to use depends on what is underneath.

- **`--cqs-bg`** is the theme's background as it is written, for what lies on the sheet: the object, the
  pane beside the messages, the fields on the bar.
- **`--cqs-surface`** is never see-through, for whatever messages scroll under or opens over them, and for
  the page of an export. A background that covers is passed on as it is written, so those themes look as
  they always did. Any other is laid over the colour that the page shows behind the object
  (`src/ui/color-behind.js`).
- **White or near-black, by the theme's text, takes that colour's place** where there is none to match, or
  none to read on: for an export, which has no sheet behind it; over an image or a gradient; and on a sheet
  too dark or too light for the theme's text. The day is a band across the conversation there.
- **Light or dark follows the theme alone** (`isDarkTheme`): its background over white or near-black,
  whatever the sheet.

**The colour behind the object is read at two moments.** When the object draws, Sense has already painted
the sheet: so it was all 17 times we looked, opening sheets and switching themes (May 2026). And when the
sheet changes colour under an object that does not draw, as while an author picks one. Sense tells the
objects nothing then. It writes the colour into the style of two elements around them, so the object
watches the style and the class of everything around it, in a see-through theme only. Pointing and scrolling
change neither, so it is quiet. Ask the page, never the sheet's own properties: in full screen Sense puts
white behind an object, on a coloured sheet too.

_Guard: `test/unit/theme-vars.test.js`, "a background that is see-through"; `test/unit/color-behind.test.js`;
`test/component/sheet-color.test.jsx`, the object itself on a sheet with a colour;
`test/guards/covering-surfaces.test.js`, which lists the rules that may use either property;
`test/component/export-document.test.jsx`, "makes a pale or deep name readable on the page a see-through
theme gets"; `test/unit/run-export.test.js`, "prints on paper of a colour"._

## 65. An image is not laid out like the frame it was measured in

A PNG is laid out twice. First in a hidden frame, where its rows are measured and cut into images. Then in
an SVG, which each page is copied into and which the browser lays out again to draw it. The first layout
decided how tall an image is, the second what is in it, and they did not agree. The rows were drawn taller
than they were measured, so an image ended before its conversation did. From 1.0.0 to 1.2.0, a tall image
of 15 messages usually had the last one cut off, one of 30 had usually lost a message, and an export of 500
short messages had lost 31. Nothing said so.

Two things differ, and neither shows in the markup:

- **The frame is in quirks mode.** It is an `about:blank` frame, which has no doctype. In quirks mode a table
  does not take over the text size and line height around it, and the messages are in a table. They were
  measured at the browser's own 16px and `normal`, and drawn at our 14px and 1.5. An SVG is always in
  standards mode.
- **The frame is laid out in the pixels of the reader's screen.** At 125%, which is common on Windows, Chrome
  makes a 1px border 0.8px, and rounds a line with inline code in it to another height. An SVG image is laid
  out at 100% on any screen.

**The second one hides from an ordinary test.** puppeteer's `deviceScaleFactor` changes `devicePixelRatio` and
no layout, so with it a doctype looked like the whole repair. Start Chrome with
`--force-device-scale-factor=1.25` to see it.

**Rule:** measure an image where it is laid out as it will be drawn, and do not count on it.

- **The frame gets a doctype and `zoom: 1 / devicePixelRatio`** (`asImage` in `src/export/export-frame.js`).
  Only a parser can take a document out of quirks mode, so the doctype is written with `document.write`:
  `srcdoc` would load later. Images are then the same, pixel for pixel, from 25% to 500%.
- **Not the zoom in Safari.** It lays out in CSS pixels on any screen, and it has a least text size. With the
  zoom, conversations came out about a third too tall on a screen at 200%.
- **Read heights from the computed style**, which gives an element's own pixels. `getBoundingClientRect` gives
  the zoomed ones.
- **In the copy, nothing may be taller than it was measured** (`src/export/rasterize.js`). Should the two
  layouts ever differ again, a message runs a few pixels into the next one, and none is lost.

**The frame a PDF is printed from is still in quirks mode, on purpose.** Its messages are 16px where a PNG
and an HTML file have 14px, and PDFs have looked like that since 1.0.0. A doctype there is a change to how
they look, not a tidy-up.

_Guard: `test/unit/run-export.test.js`, "runExport as PNG", and "prints on paper of a colour" for the PDF;
`test/guards/no-html-sinks.test.js`, which lets that doctype through and nothing beside it. jsdom lays nothing
out, so no test can tell whether the two layouts agree. After a change to the export's styles, export a long
conversation as one tall image, at 100% and at 125%: a complete image ends with the date it was exported._

## 66. Safari loses an SVG's scale, and does not wait for its pictures

A PNG is the page in an SVG's `foreignObject`, drawn onto a canvas at twice its size. Until this was repaired,
the SVG did the enlarging: its `width` and `height` were twice those of its `viewBox`. In Safari, names,
initials and day headings then came out right, and every bubble at half its size and half as far from the
corner: over the title, over the day heading, away from its name. All of 1.0.0 to 1.2.0 did this.

WebKit gives some elements a layer of their own, and paints a layer without the transforms of the SVG around
it. The scale of a `viewBox` is one of those
([WebKit bug 23113](https://bugs.webkit.org/show_bug.cgi?id=23113), open since 2009). Tried one by one, an
element loses the scale with `position: relative` or `absolute`, an `opacity` below 1, a `transform`, a `filter`
or a `clip-path`. Our bubbles are `position: relative`, and faded messages have an `opacity`.

**The pictures had a fault of their own.** WebKit decodes a large picture in the background, and leaves it out
of what it paints until that is done. A page is then painted again. An image is drawn onto a canvas once. With
twenty profile pictures of 400 KB each, 26 of the 360 in a set of exports were there. Pictures of a few KB were
there every time, which hides it.

**Rule:** draw onto a canvas from an SVG that has no scale of its own, and have its pictures decoded first.

- **The SVG is as large as its `viewBox`, and `drawImage` enlarges it** (`src/export/rasterize.js`). A canvas's
  scale reaches every layer, and the text is as sharp: it is still drawn as text, not as pixels made larger.
  Chrome's images are the same as they were, pixel for pixel.
- **Every `<img>` in the copy gets `decoding="sync"`**, there and not in the export's own markup, so a PDF and an
  HTML file stay as they are.

_Guard: `test/unit/run-export.test.js`, "is enlarged by the canvas, since Safari leaves an SVG’s own scale out for
every bubble" and "waits for every picture in it, since Safari would leave a large one out". jsdom draws nothing,
so neither has seen an image. After a change to how an image is drawn, look at a PNG from Safari. A `WKWebView` in
a small Swift program on a Mac has the same engine, and can load a test page._

## 67. A browser breaks a printed page between lines, but nothing breaks an image

A PDF is cut into pages by the browser, which puts a message longer than a page on two of them, between two of its
lines. An image has nobody to do that. The export cut a conversation between messages only, and a slide with one long
message on it was shrunk to a quarter of its size at the least. What did not fit then was cut off: on a slide the end
of a message of more than about 80 lines, in a tall image of more than about 750, and the date below it too. All of
1.0.0 to 1.2.1 did this, and nothing said so. A message of 60 lines was whole, but at a third of its size, too small
to read.

A message now continues on the next image, so we have to find its lines ourselves (`src/export/message-cuts.js`).
What cost time:

- **`Range.getClientRects()` answers a box per line, as tall as the font and not as the line.** That can be more or
  less than the line, so take the computed `line-height` around the middle of the box. An empty line has a box too,
  with no width.
- **Boxes are in the frame's pixels, and the frame is zoomed** (entry 65). A computed style is not. Do not mix them.
- **The lowest place between two lines is not empty when a table or a code block comes next.** Its border or its
  background starts there, and was left as a hairline at the foot of the image. The edges of `pre`, `table`, `th` and
  `td` belong to the line next to them.
- **A highlight can end below its line.** It is as tall as the font, with its underline in two pixels of padding under
  that. The font of Qlik Sense is 18 pixels tall in a line of 21, so the underline ends half a pixel below the line,
  and the next image started with a thin coloured line. A cut now moves clear of it, but no more than two pixels, to
  stay clear of the letters as well. Our test page never showed this, because its fonts were lower: test with one that
  is as tall for its size.
- **Boxes are measured to a 64th of a pixel, and a screen at 125% adds noise.** A cut is rounded down to a whole pixel
  of the image with that much to spare, and never made twice in the same gap: a picture taller than an image had left
  a strip one pixel high on an image of its own.

**Rule:** draw all of the message on every image that has a part of it, and hide the rest (`Part` in
`src/export/ExportDocument.jsx`). Its lines are then where they were measured, and what one image leaves out at its end
is what the next one starts with. Never shrink an image with a part of a message on it: its lines could wrap in other
places than those it was cut between.

_Guard: `test/unit/message-cuts.test.js`; `test/unit/export-files.test.js`, "cutting a message that is too long for
one image", which also cuts 500 made-up conversations; `test/unit/run-export.test.js`, "with a message too long for one
image", at 100%, 125% and 200%; `test/component/export-document.test.jsx`, "shows only the part of a long message that
is on the image". jsdom lays nothing out, so their lines are made up. After a change to the export's styles, export a
message of 100 lines with a table, a code block and highlights in it as slides, and read across the cuts: no line is
missing, halved or there twice, and no image starts with the end of a highlight._

## 68. A table is as narrow as a letter per column, or as wide as its longest words

A bubble has `overflow-wrap: anywhere`, so that a long address in it wraps. In a table the rule does more. A browser
counts the places where a word may be split when it works out how narrow a column can be, so a column could be as
narrow as one letter. A table without room for all its text then took it from the short columns: next to a long note
a column of row counts was two digits wide, and 58892 stood there as 58, 89 and 2. The sheet did this from 0.3.0 to
1.2.1, and exports from 1.0.0.

`overflow-wrap: break-word` does not count those places. Columns are then as wide as their longest word, and a table
with many of them sticks out of its message. **CSS has nothing in between**: it cannot say "whole words, as long as
they fit". A box that scrolls is no way out, because an image and a PDF cannot be scrolled, and stepping through
highlights would stop at one that is out of sight.

So both stylesheets keep the words in a table whole, and `src/ui/fit-tables.js` measures which tables are too wide
for that. It then does one thing after the other until they fit: less space around the words, long addresses split,
units below their numbers, smaller text, less room for long texts, words split, and numbers split last. `WAYS` there
has all of them in order. Try another order on many tables before changing it. These were tried on 660:

- **The smallest text before words are split:** as many split words as now in an object 300 or 420 pixels wide. An
  HTML file with three conversations had 7% fewer, but more than twice as many tables with the smallest text.
- **No shorter pieces of words after that:** 92 tables with a split number at 300 pixels, where there are 39 now. Still
  shorter pieces would leave 16, but most of the tables they help would be two to four times as tall, with words at two
  letters a line.

What cost time:

- **With whole words as the only rule, a long text gets one word on each line.** In a table that only just fits, every
  column is as narrow as its longest word. A long text therefore asks for room for a few words, until the table's text
  has shrunk to 80%. A long heading does not, because the whole table would be smaller for it.
- **Japanese has no longest word.** In Chinese, Japanese and Korean a line can end after any character, so whole words
  still made such a column one character wide. Its least width comes from the number of characters, and a little on
  top: some fonts have characters wider than an em, and a word of two broke in a column of exactly two ems.
- **A number can stand beside a long word.** Cells with a number in them were first left alone when words were split.
  "Umsatzsteuervoranmeldung 2026" then kept its full width, and it was the numbers in other columns that were split,
  in 12 of 41 tables with five columns. Now the word is split, in a column that stays as wide as the longest number in
  it. The random tables used until then had no numbers in their notes, and hid this.
- **`min-width` on a cell means something else in an export.** Its page counts the space beside the text in every width
  (`box-sizing: border-box`), and the sheet does not. So both stylesheets say `content-box` for the cells of a message.
- **Sense makes its own images and PDFs from a page with a size for column headings**, 12 pixels in May 2026.
  Neither the sheet nor the single page has that rule. In such an image, the text of a tight table became smaller
  but its headings did not. On a test page with the same rule, "Account" was split although it had room at the
  smaller size. So the object's stylesheet says that a cell has the text size of its table.
- **Nothing but the row tells that there is room again.** A bubble is as wide as what is in it, so once a table was
  made smaller, neither of them grows with the list.
- **Look at all the tables of an export before changing one.** Fitted one by one, each table has the whole export
  laid out again. 3,000 tables took 6 seconds that way, and 0.6 together.
- **An export's tables have to be measured as they will be read**: with its fonts loaded, and in a frame laid out like
  the file. Without a doctype, tables start over from a larger text size (entry 65).
- **A category's label is not in the text of a cell, but it is in its width.** It is generated content, and the
  `nowrap` that keeps a number on one line reached it as well. The column was then as wide as the number and its
  whole label, and the note beside it got one word on each line. In a table a label starts with a space and may wrap,
  so it goes below its value.
- **The box of a label can reach out of its cell.** It is drawn again on every line (`box-decoration-break: clone`),
  but when Chrome breaks a line it does not count the closing side of the box, and Safari's engine counts neither. In
  a tight table the box would then cover the first letter of the next cell. So it is narrower there, and a cell with
  a highlight in it keeps room for both sides.
- **The first lane of an export is 24 pixels wider than the others**, which have a gap on their left. A table that is
  whole there can be split in the next lane, so look at them all.
- **The page of an export is a table too**, and the rules for its cells reached the tables in messages. Every column
  after the first had 18 pixels too much on its left, and column headings were not bold. Rules for the page's own
  cells name the row they are in: `.cx-row > td`, never `.cx-board td`.
- **In an export, a bubble on the right is as wide as what is in it**, so no table was ever too wide for one. In 1.2.2
  such a table kept its full width. It covered the conversation beside it, and in the first lane its first columns were
  cut off at the edge of the page. The pages this was tried on had messages on the left only. The bubble now has
  `max-width: 100%`.

**Rule:** never let a column shrink below its longest word without measuring that the table needs it. A word cut in
two can still be read, but a number cut in two reads as two numbers.

_Guard: `test/unit/fit-tables.test.js`; `test/component/bubble-body.test.jsx`, "a table";
`test/unit/run-export.test.js`, one test for each kind of file; `test/component/export-document.test.jsx`, "gives a
table in a message the look it has in the object, not that of the page around it" and "gives a right-hand message no
more than its own room, however wide the table in it is";
`test/component/markdown-highlights.test.jsx`, "lets a label in a table of the object go below its value, which
stays on one line" and "has room for the box of a label in its cell in a tight table of the object". jsdom lays
nothing out, so `test/helpers/table-layout.js` works out the widths of columns as a browser does, with letters that
are all as wide. jsdom also ignores which selector is the more specific, so the test of an export's page lists the
rules that match instead. After a change, look at a table of five columns with a long text in one of them, once with a
number in it and once in Japanese, in an object 300 pixels wide, on both sides of every lane of an export of three
conversations, and in Sense's own **Download as...** of a narrow object._

## 69. An image cannot fetch the pictures in its messages, and the browser may refuse to hand them over

A PNG is the page in an SVG, and an SVG that is drawn as an image loads nothing from the network. What it shows has to
be inside it as a data URL. Fonts and avatars were, from the start. The pictures in Markdown messages were not: from
1.0.0 to 1.2.2 each one was a broken-picture icon with its description. The image also had a long empty end, because it
was measured in the export's frame, where the pictures had loaded. The PDF is printed from that frame, and was right.

An HTML file had each picture's address, as the message has it. `/content/Default/sales.png` is a picture in a content
library on the sheet, and nothing in a file on someone's own disk. Neither is `//a.example/sales.png`.

`inlinePictures` in `src/export/export-assets.js` now fetches them first, for both. What cost time:

- **A picture that is on the sheet can be refused, when the same picture on its own is not.** An `<img>` asks for a
  picture without saying which page it is for. Amazon S3, and other storage set up like it, sends
  `Access-Control-Allow-Origin` only in answer to a request that does say so. The browser keeps the first answer, which
  has no such header, and later refuses it to `fetch`. So `fetchBlob` asks once more with `cache: 'reload'`. This turned
  avatars into initials as well, in all three formats.
- **On an https page an `http:` address works for an `<img>`, and not for `fetch`.** Chrome asks for such a picture over
  https instead, while `fetch` is refused. So `addressLoaded` gives `fetch` the address with `https:`.
- **A page to sign in on is an answer like any other**, with status 200. A picture only counts as one when an `Image`
  has loaded it. Its content type is not looked at, since storage often has the same one for every file.
- **A photo has far more pixels than an image can show.** A conversation is 1160 pixels wide in an image, and a photo
  from a phone 4000. Twenty of them made an SVG of 150 MB. A large one is made smaller first.
- **A picture has no size until it has loaded, not even from a data URL.** Every image of an export is drawn anew, with
  pictures of its own. So wait for them after each render, before anything is measured.
- **A picture as tall as a slide ends up on several.** The time below it goes on the next one, and the picture is cut
  in two when text comes before it. So on a slide a picture is at most two thirds of the slide's height. One more than
  three times as tall as it is wide would then be too narrow to read, and is cut instead.
- **A picture is in an HTML file once for every message that shows it.** A large one can therefore make a very large
  file, however few there are. The reader of a file can also zoom in on a screenshot. So a large picture stays 2560
  pixels wide in a file, until they are 50 MB together, and is as small as in an image after that.

A picture that cannot be had is a box with its description, and the notice says how many there are. There is no way
around a site that does not allow it. A canvas with such a picture on it cannot be read either. An HTML file links to
one on another site instead, with its whole address, since the browser that opens the file may well show it.

**Rule:** what an image or a file shows has to be inside it, and loaded, before anything is measured. Try a new kind of
content with an address on another site too, after the sheet has shown it. Open an HTML file from a disk: a page of
Qlik Sense also finds what the file does not have.

_Guard: `test/unit/export-assets.test.js`, "pictures in messages"; `test/unit/run-export.test.js`, "with pictures in
its messages", for a PNG and for HTML; `test/component/bubble-body.test.jsx`, "are found by an export where they are
drawn", which compares the addresses with those on the sheet; `test/component/export-document.test.jsx`, "with pictures
in its messages". jsdom loads no pictures and has no cache, so their answers are made up. After a change, export a
message with a picture from the page's own server, one from a site that allows copying and one from a site that does
not, all three after the page has shown them._

## 70. Chrome gives back an empty text for a page that is too long, and no error

An HTML export writes its page with `XMLSerializer`. Each picture is in it as a data URL, once for every message that
shows it, and so is each avatar. An avatar of 140 KB is 187,000 characters. A conversation of 5,000 messages, the default
for **Maximum messages**, can show it 3,000 times. That is more than the longest string Chrome has, 536,870,888
characters.

`serializeToString` then answers an empty string. The export saved a stylesheet with no page, and the corner said
**Saved 5,000 messages as HTML**. It was like that from 1.0.0 to 1.2.2. Putting strings together to one that is too long
does throw an error, `Invalid string length`, so nothing but the file itself showed the fault.

`filePictures` in `src/export/export-assets.js` now counts what each picture takes up, times the messages that show it,
and stops at 400 MB. The pictures in messages come first. An avatar that there is no room for is drawn as initials. For a
conversation whose text alone is too long, `exportHtml` takes an empty page for the error it is.

**Rule:** count what is repeated before writing it out, and look at what came back before saying that it was saved.

_Guard: `test/unit/export-assets.test.js`, "leave the avatars what room there is, each time one is shown";
`test/unit/run-export.test.js`, "saves no empty file, which is what Chrome writes when it is too long". Both stand in for
a browser, which needs hundreds of megabytes to get there._

## 71. A picture that may be no wider than its message shrinks to nothing in a table

On the sheet, a picture in a Markdown message always had its own width. A photo of 4000 pixels stuck out of its message
by 3300, covered the conversations beside it, and the list scrolled sideways. A table with that photo in it was as wide
as the photo. `fitTables()` then made its text as small as it gets and split all its numbers, and it was still too wide.

`max-width: 100%` is right for a picture between the lines of a text. **In a table it does more.** A column gets its
width from what is in it, so a browser takes a limit in percent to mean that the picture can be as narrow as you like,
and gives the room to the long text beside it. Exports have had that rule since 1.0.0. An icon of 16 pixels was 5 wide in
an export of one conversation, and could not be seen in one of three.

So `fitTables()` gives the pictures in a table a least width too. At first it is all of their own, so a table that fits
looks as it did. In a table that is too wide they get narrower before the text gets smaller, and then once more before
the text gets as small as the time. A photo can end up as small as an icon. An icon of 16 pixels keeps its size, and a
larger one gets no narrower than twice the size of the text. These numbers come from 300 random tables with pictures, at
three widths. Try another order on many tables before changing it.

What cost time:

- **A picture has no width until it has loaded, and it can load before anyone watches the table.** React runs a layout
  effect in the step that draws, and other effects a little later. A picture that the browser has kept can load in
  between, and the table is never fitted to it. In Safari's engine that showed in 55 of 900 tables. So `FittedTable` fits a
  table and starts to watch it in the same step.
- **A table does not tell that a picture in it has loaded.** Beside a long text it is as wide as its message either way.
  So `keepFitted` listens for `load`. The event does not bubble, but it can be caught on its way down.
- **A least width and a limited height put a picture out of proportion.** On a slide, a picture is at most two thirds of
  the slide's height. A tall one with its own width as the least kept that width and lost only height. `widthOf` works out
  how wide it is at the height it gets.
- **A word that has to stay on its line sticks out of a cell with a large picture**, which takes up the whole line. A
  word stays beside an icon, and may go below anything larger.
- **The room that a column keeps for a picture is its least width, not the width it is drawn at.** An icon that was drawn
  wider pushed the number beside it up to 12 pixels into the next column. The test pages only had icons of 16 and 24
  pixels, where that hardly shows. Qlik Sense's own icon of 32 pixels showed it. So an icon is drawn at its least width.

**Rule:** a limit in percent takes away the least width of what it limits. Look at it in a table, beside a long text.

_Guard: `test/unit/fit-tables.test.js`, "with pictures", and the test of `keepFitted` with a picture that has loaded;
`test/component/bubble-body.test.jsx`, "are as wide as their message at the most" and "is fitted to a picture that loads
at once, as one does that the browser has kept". jsdom loads no pictures and lays nothing out, so their sizes are made
up, and `test/helpers/table-layout.js` treats them as a browser does. After a change, look at a table with a photo, a long
text, and icons of 16, 32 and 48 pixels beside numbers, in an object 300 pixels wide and in an export of three
conversations, in Safari as well._

## 72. A scrollbar that takes up room has every message laid out twice

In 1.2.2 and 1.2.3, with **Virtualize long conversations** off, a sheet with 200 tables in three conversations was busy
for 30 seconds in Qlik Sense. On the test pages the same conversations took half a second.

Each table is fitted by itself, which can take 17 layouts. That is no problem as long as a layout costs little: only the
one message has changed. In Qlik Sense a layout took 11 ms, and all 200 messages were laid out in it, twice.

The list is as high as the object has room for. But `.main`, which holds it, was `flex: 1 1 auto`. With `auto` the browser
first works out how high all the messages are together, at the whole width of the list. Then it finds that they have to
scroll, and lays them out again in the width that the scrollbar leaves. It can use what it knows about a message again
only at the same width. With two widths in turn, nothing could be used again, however small the change was.

With `flex: 1 1 0%` there is nothing to work out first. Then there is one width, and a layout takes 0.1 ms, also with 1,000
messages. Everything that holds the list and stands in a column needs it, all the way out to the object. With lanes that
is `.laneBody` too, and also `.laneColumns` when they scroll on their own. On `.main` alone it did nothing for them.

What cost time:

- **The test pages could not show it.** puppeteer starts Chrome with `--hide-scrollbars`, and on a Mac scrollbars often
  take up no room at all. In Qlik Sense they always do: its stylesheet gives them a width.
- **The first explanation was wrong.** It was that Qlik Sense's own page has to be laid out around the object. Limiting
  the layout to one element after the other, from the table outwards, showed where the cost arose: between the list and
  the outermost element of the object, so in our own styles.
- **The first repair could leave the object blank.** `contain: size` on the list is just as quick. But a web page can give
  the object a frame with no height of its own, and there the list was then 0 pixels high. `flex-basis: 0` does the same.
  In such a frame, `0%` means as high as the messages, as `auto` does.

**Rule:** measure what a layout costs with a scrollbar that takes up room. Start puppeteer with
`ignoreDefaultArgs: ['--hide-scrollbars']`, and give the page `::-webkit-scrollbar { width: 14px; }`.

_Guard: `test/component/list-height.test.jsx`. It reads the styles only. After a change to how the list, the lanes or the
side pane are laid out, turn the setting off for 200 messages with tables, and look at how long the page is busy. Look at
the object in a frame without a height too._

## 73. Qlik Sense photographs the object when nebula says that it is drawn, and the pictures came later

For its own downloads, Qlik Sense draws the object again, in a page of its own on the server, and photographs it
(entry 63). With 1.2.3, eight of ten images of one object had neither of two photos in its messages, and two had only the
first.

That page waits for one thing, as its client code shows (May 2026): the promise that nebula's `render()` answers with.
nebula keeps it open until the promises given to `usePromise` have settled. It knows of nothing else that an object may
still be busy with. Two things came later:

- **What React draws.** `root.render()` asks for a drawing, and returns before it is there. On a test page that makes the
  same calls as Qlik Sense, the messages were there in time in 1 of 17 cases. In Qlik Sense they always were, by luck.
- **The pictures.** A browser asks for a picture only once the message with it is drawn.

**Rule:** whatever a download has to show must be there when nebula's promise settles. So a snapshot is drawn at once,
with `flushSync` (`src/ui/chat-renderer.js`), and waits in a `usePromise` for the pictures that can be seen
(`src/ui/pictures-in-sight.js`). Anything new that comes later than the rows needs the same.

- **The wait ends after two seconds, whatever is missing.** Qlik's support articles say that the printing service gives up
  after 10 seconds, unless it is set up otherwise. The reader then gets an error and no file. A picture that does not
  exist says so at once, but one whose server does not answer says nothing.
- **Only what can be seen counts.** A snapshot draws every message, also those below the edge of the picture. A browser
  need not load what is out of sight, and then never says that it has.
- **It looks again after each picture.** One that has loaded moves what is around it, and can bring another into sight.
- **The tests' stand-in for nebula ran effects inside React**, where `flushSync` cannot draw. nebula runs them outside, and
  `test/helpers/object-host.jsx` does now too.

_Guard: `test/component/sense-download.test.jsx`, with nebula itself instead of the stand-in;
`test/unit/pictures-in-sight.test.js`; `test/unit/chat-renderer.test.js`, "has drawn a snapshot when it returns, for Sense
to take its picture". jsdom loads no pictures. After a change, download an object with two large photos from Qlik Sense,
as an image and as a PDF._

## 74. Safari places everything around a scrollbar before it knows that there is one

A line of code that is too long for its message gets a scrollbar of its own. In Safari the bar covered what was below the
code: half a line of text, or the time and the **Details** link. When the object became so wide that the code fitted, a gap
could stay where the bar had been. Both went away once anything had the message laid out again, so they looked like chance.

With `overflow-x: auto`, a browser finds out in the layout whether a block needs a scrollbar. Inside a flex box or a grid,
Safari puts that off until everything in it has its place. Then it adds or removes the bar, lays out the block alone, and
does not look at what is around it again. Every message is in several flex boxes. In Chrome the bar is part of the layout.

**Rule:** a scrollbar that takes height has to be asked for in the style. `src/ui/code-blocks.js` looks which blocks have a
line that is too long, and gives them `overflow-x: scroll`. Safari counts that bar from the start.

- **`auto` keeps a bar that is there until after the layout.** So a block that no longer needs one is laid out with `hidden`
  first, and goes back to `auto` after that.
- **It must not stay `hidden`.** The observer tells when a block has another size, not when the text in it becomes wider, as
  it does when a reader widens the space between the letters. The end of such a line would be out of reach.
- **It takes a scrollbar that takes up room.** In Qlik Sense they all do, because its stylesheet gives them a size.
- **`scrollbar-gutter` in Safari keeps free what the system's own scrollbar takes,** 17 pixels here, also where the page
  has given its scrollbars 14. So the lines between the headers of conversations that scroll together can be up to
  2.5 pixels off there. That is left as it is.

_Guard: `test/unit/code-blocks.test.js`, on a stand-in for a page that is laid out as Safari does it, and "a code block" in
`test/component/bubble-body.test.jsx`. jsdom lays nothing out. After a change, look at a long line of code in Safari's own
engine, with text below it: when it is drawn, after the object has become wider and narrower, and with another text._

## 75. Qlik Sense hides the outline of what has the focus, and a virtualized list takes the focus away

The arrow keys went through a conversation, and in Qlik Sense nothing showed which message they had reached. Our stylesheet did give
it an outline. The client's own has `[data-testid="sense-analysis-content"] :focus { outline: none }`, which outweighs a rule with
one class.

The missing outline hid a second fault. The keys stopped working now and then, and nobody could see that the focus was gone. The
list draws only the rows near the view. When it takes away the row that has the focus, the browser moves the focus to the body of
the page, and the next key reaches nothing in the object.

- **Scrolling does that.** It took the object's only tab stop as well: that was the message with the focus, or the first one.
- **End can do it in a long conversation.** The list draws the rows there, measures them, and may draw the last ones anew, as other
  elements. The right message had the focus, for a moment. In Safari's engine that was the rule.
- **So does closing the details with their own button,** where no list is involved.

**Rule:** what shows the focus is styled with a selector heavier than the client's, `.root .bubble:focus-visible` for one. And the
browser's focus is kept with the message that has the keyboard in one place, `src/ui/roving-focus.js`, whatever takes a row away.

- **While the row is gone, the list has the focus,** and the tab stop, and gives both back when the row is drawn again.
- **It learns of it from the row's ref, and acts in a microtask.** React cleans up a ref while the element is still in the page:
  the last moment to see that the focus is in it. The new element is not there yet then, and React gives the focus back to one that
  stays. A microtask comes after both, and before the next key.
- **It takes the focus from nothing but what is going away.** A list that is drawn anew leaves the search box and the other objects
  on the sheet alone.
- **It moves the focus without scrolling.** That would undo a step's scroll to its mark, and can scroll the Sense sheet.

_Guard: `test/component/chatlog-keyboard.test.jsx`, on a stand-in for the list that draws ten rows, and draws them anew when told
to. jsdom does not work out the outline of a button or a link, so `outlineOf` in `test/helpers/stylesheet.js` weighs the rules.
After a change, use real keys on a long conversation in Qlik Sense: **End** and **↑**, the wheel and **↓**, **Tab** through a message
with a link, and the details' ×. Events that a script sends move no focus._

## 76. The library's two lists are one component, and it goes on with the days it was given last

**Timestamp (numeric)** was cleared in the property panel, and three of a conversation's seven messages were left, under the day
headings that should have gone. Turning **Date separators** off did the same. So did a reader's selection that left only messages
without a timestamp, and nothing on the screen said that some were missing.

`react-virtuoso` exports `Virtuoso` and `GroupedVirtuoso`, and we draw the one or the other, depending on whether there are days to
show. They are one component under two names. So React sees no other list when the days go, only other props, and keeps the one it
has. The library sets what it is given and ignores what is gone, so the old `groupCounts` stayed in force. They count headings and
messages together: a total of seven gave four headings and three messages.

**Rule:** the two lists have a `key` each in `src/ui/ConversationList.jsx`, so that a list whose day headings come or go gets a new
virtualizer.

- **A new virtualizer starts at its top.** The reader is put back at their message, as after a selection, also when the messages are
  the same as before.
- **Not with `initialTopMostItemIndex`.** The library hides its rows until it has found that item, and a hidden row cannot take the
  focus. The keyboard's message then lost it to the list.
- **A stand-in for the library has to be one component too.** Ours wrapped the two exports in two, so React told them apart in the
  tests, and only there.

_Guard: "when the date separators go" in `test/component/chatlog.test.jsx`, on the library itself, and "the day headers" in
`test/component/conversation-list.test.jsx`._

## 77. The client keeps one layout per object, and brings it up to date

With whole conversations on, the conversation was one selection behind. Ada selected: nothing changed. Then Göran: Ada's conversations
came up. A lane header confirmed: every lane stayed. Turned off and on, the mode showed what was selected. It was so in every release
from 1.1.0 to 1.2.7, in conversations of up to a thousand rows.

`getLayout()` answers with the same object for as long as the model lives. The engine sends what has changed, and the client patches the
layout it handed out before. So a layout kept from before a selection holds the one after it, and the two are `===`. Measured in Qlik
Sense May 2026, on an object on the sheet and on a session object.

The rows are read twice after a selection. First for the object's own new layout, when the widened cube has not answered yet: its layout
from before holds the first thousand rows, which is all of a shorter conversation. Then again when the widened cube has changed. The
second reading was skipped, because the rows had come "from these same layouts": what the order button asks, so as not to read rows
again that are only turned around.

**Rule:** a layout that is kept to be compared is an object of its own. `readWidened` in `src/qix/whole-conversations.js` is the one place
that asks for a widened cube's.

- **The copy is one level deep.** That tells two answers apart. It does not keep the old one: the hypercube in it is the client's, and
  goes on changing.
- **The object's own layout is not affected.** Qlik Sense gives the object another one after every change, or no selection would show with
  the mode off either.
- **A stand-in for the client has to do as the client does.** Ours gave a new layout with every answer, so in the tests a selection was
  followed at once.

_Guard: "when something is selected" in `test/component/whole-conversations.test.jsx`._

## 78. A copy of a cube stays as it was made

With whole conversations on, a developer's changes did not show: another message text, another dimension, a field under **Message
metadata**, a timestamp cleared. They showed once the mode was turned off and on, or the sheet was loaded again.

The widened cube is a session object made from the object's properties, and nothing ties it to them after that. It was made anew only
when its scope changed, and the scope was worked out from the copy's own layout, which had the dimensions from before.

**Rule:** at each new layout of the object, the definition a widened cube would have now is compared with the one it was made from. Where
they differ, another cube takes its place.

- **The definitions are compared, not the layouts.** A measure with a label looks the same in the layout whatever its expression.
- **They are compared as text.** The effective properties come back as the same text, during a selection and after it: measured on three
  objects in Qlik Sense May 2026. Asking for them took 3 ms with the engine at rest, and up to 200 ms while it worked out a selection.
  Nothing waits for the answer.
- **The old cube stays until the new one can be read,** or the reader would see the strict conversation in between.
- **It is replaced, not changed.** Its layout would be brought up to date in place (77), and the rows still on the screen would then be
  read by the columns of the new one.
- **One is made at a time, and the last ask counts.** Of two at once, the slower one would stay.
- **None is replaced while a selection is open** (49). It is owed, and made once the selection is confirmed or cancelled.
- **When the object cannot be asked, the cube there is stays.** When the engine refuses the new one, the corner says so, and the strict
  conversation shows.

_Guard: `test/component/whole-conversations.test.jsx`, and "when there is a widened cube already" in
`test/unit/whole-conversations.test.js`._
