<!--
Published in ptarmiganlabs/chatbox.qs-docs#67, into the site's preview branch. Goran approved the pages on the preview on
2026-12-26, and they went to production the same day (ptarmiganlabs/chatbox.qs-docs#69). All four version lines, since every
release from 0.6.0 to 1.2.6 has the fault.
Pages: Reference, "Keyboard shortcuts", v1.2 only: three rows and a 1.2.7 gate. Copying and exporting, "Copying one message", v1.2
only: how to copy a message without the mouse. Troubleshooting, in all four lines: a new entry, "Enter opens the details instead of
copying a message"; the older lines name the release that repairs it, and say what to do until then.
Not tried: Qlik Sense in Safari, Edge or Firefox.
-->

# The buttons and links in a message work from the keyboard

_Requires Chatbox.qs 1.2.7 or later._

## What changed

**Tab** goes from the message that has the keyboard to its copy button, its links and **Details**. Once you had moved to a
message with the arrow keys, **Enter** and **Space** didn't do there what they should:

- On the copy button, they opened or closed the message's details. Nothing was copied.
- On a link, **Enter** did the same. The link didn't open.
- On **Details**, **Enter** selected a keyword's value instead of opening the details, when that keyword was the last one
  stepped to and stood in the message.

Now they press the button or open the link:

| Keys                                      | What they do                          |
| ----------------------------------------- | ------------------------------------- |
| **Enter** or **Space** on the copy button | Copies the message                    |
| **Enter** or **Space** on **Details**     | Opens or closes the message's details |
| **Enter** on a link                       | Opens the link                        |

To copy a message without the mouse, press **↓** or **↑** until you are at the message, then **Tab** and **Enter**.

## What it does not change

- **Enter** and **Space** on the message itself. **Enter** selects the value of the keyword stepped to when it is in the
  message, and otherwise opens or closes the details. **Space** opens or closes the details.
- **Space** on a link. It still opens or closes the message's details: browsers open links with **Enter** only.
- **The arrow keys, Home, End, Page Up, Page Down and Escape.** They do the same from a button or a link as from the message.
- **Tab in Safari.** It passes over links, as it does on every web page. **Option+Tab** goes to them.
- **Clicks** on the message, its buttons and its links.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- Part of [chatbox.qs#89](https://github.com/ptarmiganlabs/chatbox.qs/issues/89), its first point. The other points about the
  keyboard have a draft of their own, `the-keyboard-shows-and-keeps-its-place-in-a-conversation.md`. Both belong in the same table
  of the reference, so publish them together or one right after the other.
- The version gate assumes that this ships in the first release after 1.2.6; check the open release-please pull request's title.
- It was so for links since 0.3.0, which brought the keys, and for the copy button since it came in 0.6.0.
- Pages: the **Keyboard shortcuts** table in the reference, which has rows for **Enter** and **Space** on a message, and
  **Copying one message**, which says that the button appears "while the keyboard is on it" and not how to press it.
- The reference also says, above that table, that the conversation is one stop for **Tab**. Up to 1.2.6, links and code blocks that
  scroll sideways were stops of their own, in every message that was drawn. The other draft's change makes the sentence true.
- The fault was seen in Qlik Sense Enterprise on Windows May 2026 with 1.2.6, in Chrome, with real key presses: before the
  first arrow key, **Enter** and **Space** copied the message and **Enter** reached the link; after it, they opened and closed
  the details. The repair was tried there in the same way on 26 December 2026, with a test build: all three rows of the table hold.
