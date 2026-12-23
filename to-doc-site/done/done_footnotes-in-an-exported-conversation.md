<!--
Not published. Goran decided on 2026-12-23 that this one is not worth a place on the site.
Why: no page of the site mentions footnotes, in any version line. The change shipped in 1.2.0, not in 1.1.2 as
the draft assumed, and 1.2.0 is the first release of the v1.2 line, so a page there would have no older
behaviour to set it against. An exported conversation now shows what the sheet shows, which leaves a reader
nothing to know or do.
If footnotes are ever described on the site, "What it does not change" below has what they do, checked on
2026-12-22.
-->

# An exported conversation no longer adds a "Footnotes" heading

_Requires Chatbox.qs 1.1.2 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can have footnotes:

```text
It doubled after the upgrade.[^1]

[^1]: Measured on 12 December.
```

**Export conversation…** used to put the heading **Footnotes** above them, in the PDF, the PNG images
and the HTML file alike. Nobody had typed it, and the sheet did not show it. The heading is gone: the
footnotes follow the message text, as they do on the sheet.

## What it does not change

- **The sheet**, and Qlik Sense's own image and PDF export, did not show the heading before either.
- **A heading in the message itself** stays, even one that says _Footnotes_.
- **Screen readers** still read the heading out, on the sheet and in an HTML export.
- **The footnote numbers, and the arrow after each footnote, open nothing**, on the sheet or in an
  export. An export underlines them as it does links, but a link in a message opens only when it leads
  to a web page.
- **A file exported earlier** keeps the heading. Export the conversation again to be rid of it.

---

## Notes for the publishing pass — remove before publishing

- The version gate assumes the next release is a patch; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **Exporting the whole conversation**. The site says
  nothing about footnotes today, so one line may do, or none.
- Checked on 22 December 2026 in Qlik Sense May 2026 with Chatbox.qs 1.1.0: neither the sheet nor
  **Download as → Image** shows the heading, because Sense's own stylesheet hides the class it carries.
  Other Sense versions were not checked; from this release the object hides it itself.
- The PDF, PNG and HTML exports were drawn in Chrome from the source, before and after the change, not
  from a build installed in Sense.
