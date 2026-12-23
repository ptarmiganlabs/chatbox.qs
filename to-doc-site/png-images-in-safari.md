# PNG images made in Safari now look right

_Requires Chatbox.qs 1.2.1 or later._

## What changed

In Safari, **Export conversation…** made a **PNG** that could not be used, both as **Slide-sized, 16:9** and as
**One tall image**. The bubbles were drawn at half their size and in the wrong place: away from the names they
belong to, and on top of other text. People's pictures could be missing as well, when the picture files were
large.

A PNG made in Safari now has every bubble in its place and at its full size, with everyone's picture.

### If you have made PNG images in Safari

This affects every version from 1.0.0 to 1.2.0. The images are easy to recognize: small bubbles, crowded
towards the top left, with the names left behind. Export those conversations again after you upgrade.

## What it does not change

- **Images made in Chrome or Edge** come out exactly as they did.
- **PDF and HTML files** never had this fault.
- **Qlik Sense's own Download as...** makes its image in another way, and was not affected.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking the repair of tall images (`one-tall-image-holds-every-message.md`).
- The version gate assumes this ships in the same patch release as that repair; check the open release-please
  pull request's title. If it ships in the one after, "from 1.0.0 to 1.2.0" becomes "to 1.2.1".
- Proposed page: Usage → Copying and exporting, under **PNG**, as a short callout. "If you have made PNG images in
  Safari" is for readers of 1.0, 1.1 and 1.2 alike, so it belongs in the Troubleshooting page of each of those
  lines.
- Checked in the engine of Safari 27.2 (WebKit, on a Mac), **not in Safari itself, on an iPad or on an iPhone**.
  1.0.0, 1.1.1 and 1.2.0 all have the fault there. With the repair, 22 kinds of export with 3,966 messages came
  out right, and so did three large ones with 4,400.
- PDF and HTML were checked in the same engine: three conversations with 116 messages, every bubble in its
  place, large pictures included. A PDF of conversations side by side came out on portrait paper there,
  shrunk to fit and without its right margin, and as it should on landscape paper. Whether Safari turns the
  paper itself was not tried. If it does not, the page should say to choose landscape in the print dialog.
- In Chrome, the images were compared pixel by pixel with those made before the repair: no difference. Edge has
  the same engine as Chrome and was not tried. Firefox was not tried either.
- A picture inside a Markdown message is still a broken-image icon in a PNG, in every browser. PDF and HTML show
  it.
