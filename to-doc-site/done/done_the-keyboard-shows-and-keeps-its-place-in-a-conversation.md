<!--
Published in ptarmiganlabs/chatbox.qs-docs#68, into the site's preview branch. Goran approved the pages on the preview on
2026-12-26, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#69).
Pages, v1.2: Using Chatbox.qs, a new section, "Reading with the keyboard", with a picture of the outline; Reference, "Keyboard
shortcuts", with a 1.2.7 gate; Searching, where a search starts after a scroll; Side by side, the arrow keys from a message.
In all four lines: Troubleshooting, a new entry, "The arrow keys stop working in a conversation".
Corrected on the older lines' Reference pages: up to 1.2.6, links on screen and wide code are stops for Tab as well.
Out of date below: the repair has been tried in Qlik Sense. On 2026-12-26, in Enterprise on Windows May 2026, in Chrome, with real
key presses and a test build with the same code as 1.2.7, everything in the table held.
Not tried: Qlik Sense in Safari, Edge or Firefox.
-->

# The keyboard shows and keeps its place in a conversation

_Requires Chatbox.qs 1.2.7 or later._

## What changed

The arrow keys go through a conversation message by message. In Qlik Sense nothing showed which message they had reached, and it
took little to lose the place.

**An outline shows where you are:** around the message that has the keyboard, and around a button, a link or a block of code in it
that you go to with **Tab**. A click shows none until you press a key.

**The keys go on from where you are.** In Qlik Sense, press **Enter** on the object to go into it. Then:

| What you do                                                  | What happens                                                                             |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **Tab** to the conversation, then **↓** or **Enter**         | **↓** goes to the next message, **Enter** opens the details                              |
| Click a message or something in it, then **↓**               | Goes to the message below the one you clicked                                            |
| **End** in a long conversation, then **↑**                   | Goes to the last message, then to the one above it                                       |
| Scroll away from the message, then **↓**, **↑** or **Enter** | Goes to the message at the top of what is on screen                                      |
| Scroll, then go to the conversation with **Tab**             | Goes to that message as well                                                             |
| Close the details with **×** or **Close** from the keyboard  | You are back at the message                                                              |
| **Escape** anywhere in the object                            | Closes the details, lets go of the highlight or match stepped to, then leaves the object |

Before, the first **↓** after **Tab** did nothing, and after a click it went to the first message. After scrolling away, after closing
the details and sometimes after **End**, no key worked until you clicked a message. **Tab** passed over a conversation whose first
message was out of sight. **Escape** worked on a message and in the search box only.

**Tab gets past a conversation sooner.** Links, and code that is too wide for its message, were stops in every message on screen,
even in an object you had not gone into. Now they are stops only in the message that has the keyboard.

**The keys scroll wide code.** Go to it with **Tab**, then press **→** or **←**. With conversations side by side, those keys went to
the neighbouring conversation instead, and in Safari **Tab** didn't stop at the code.

## What it does not change

- **What the keys do on a message.** **↓** and **↑** go one message on or back, **Page Down** and **Page Up** ten, **Home** and
  **End** to the first and the last.
- **An object you have not gone into.** It leaves the keys to Qlik Sense, also after a click on one of its messages.
- **Scrolling.** The wheel, the scrollbar and the overview ruler move what is on screen, not the keyboard. Scroll back, and the same
  message still has it.
- **Escape in the search box.** The first press clears it, the next leaves the object.
- **Tab in Safari.** It passes over links, as it does on every web page. **Option+Tab** goes to them.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89): its points on the roving focus, on **Escape** and
  on the lost tab stop, and what came up while they were tried: the missing outline, **End**, the details' button, and the extra
  stops. Its points on how things look are not in this change.
- The version gate assumes that this ships in the first release after 1.2.6; check the open release-please pull request's title.
- Publish it with `buttons-and-links-in-messages-work-from-the-keyboard.md`, or right after it: both change the **Keyboard
  shortcuts** table in the reference. **Selecting from the keyboard** is worth a look as well.
- The sentence above that table, that the conversation is one stop for **Tab**, is true from this version on.
- The faults were seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.6, in Chrome, with real key presses. The repair was
  tried with real key presses in Chrome and in Safari's engine, on a page with the client's rule for outlines. It has not been tried
  in Qlik Sense: go through the table there before publishing.
- A picture of a message with its outline, on the test app's sheet, would show the change best.
