# Pictures in messages are in PNG exports

_Requires Chatbox.qs 1.2.3 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can show pictures, such as a screenshot or a photo of
a product. The sheet and a PDF showed them, but a **PNG** made with **Export conversation…** did not. It had a
broken-picture icon with the description in the place of each picture, and often a long empty part at its end.

A PNG now has the pictures, each no wider than its message.

### On slides

On a **Slide-sized, 16:9** image, a picture takes up two thirds of the height of the slide at the most. A screenshot from
a phone is therefore whole on one slide. A picture more than three times as tall as it is wide would be too narrow to
read that way. It keeps its width, and continues on the next slide.

### When a picture cannot be included

A PNG has to hold a copy of every picture. A website decides whether other pages may copy the pictures it has. When a
picture cannot be copied, the PNG has a box with its description, such as **Picture: Sales by region**. The corner of the
object then says how many are missing:

> Saved 12 messages as an image. 1 picture could not be included.

| Where the picture is                                              | In a PNG                   |
| ----------------------------------------------------------------- | -------------------------- |
| On the Qlik Sense server, for example in a content library        | Included                   |
| On another website that lets other pages copy its pictures        | Included                   |
| On another website that does not                                  | A box with its description |
| On a website that wants its own sign-in, or takes long to respond | A box with its description |

There are three ways to get such a picture into an export:

- **Put it in a content library** on the same Qlik Sense server, and use that address in the message.
- **Ask whoever runs the website to allow it** for the address of your Qlik Sense server. The name for this is CORS, and
  the header that the website has to send is `Access-Control-Allow-Origin`.
- **Export a PDF instead.** It shows the same pictures as the sheet, wherever they come from.

A conversation with many large photos takes longer to export. After about half a minute, the pictures that have not
arrived yet are left out, and counted as missing.

### Avatars that were initials in an export

Some avatars were on the sheet, but initials in an exported PDF, PNG or HTML file. It happened with pictures in Amazon S3,
and other storage that is set up like it, even when copying was allowed. Those avatars are now in the export too.

## What it does not change

- **HTML files** hold the address of each picture in a message, not the picture. The browser of whoever opens the file
  loads it from there. An address that starts with `/`, such as that of a picture in a content library, only works on the
  Qlik Sense server, so that picture is missing in the file.
- **PDF files** already had the pictures in messages.
- **The sheet**, and Qlik Sense's own **Download as...**, are as they were.
- **Plain text messages.** With **Message body** set to **Plain text**, a picture is shown as it was typed.
- **An animated picture** does not move in a PNG. It shows its first frame.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking tables in exports for 1.2.2.
- The version gate assumes that this ships in the first release after 1.2.2; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **PNG**, in the 1.2 line. A Troubleshooting entry, "Pictures in
  messages are missing in a PNG", fits 1.0, 1.1 and 1.2. Up to 1.2.2 every picture is missing, and after that only those
  that cannot be copied.
- The site does not say yet that a Markdown message can show pictures. Usage, under **The body**, could say so, with an
  example such as `![Sales by region](/content/Default/sales.png)`. Such an address works where the address of Qlik Sense
  has no virtual proxy prefix in it. With one, the prefix comes before `/content`: check that on a server first.
- A picture helps here: the same slide with a phone screenshot in 1.2.2 and now.
- Checked with a test page that makes real exports in Chrome and in Safari's engine, at 100%, 125% and 200%: JPEG, PNG,
  WebP, AVIF, GIF and SVG; pictures in lists, tables, quotes and links; twelve photos of 12 megapixels each, 0.9 seconds;
  300 pictures, 12 seconds. Each row of the table above was tried as well, with a server that stands in for each kind of
  website.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome, with pictures from two content libraries, one of
  them with a space in its name: one tall image, slides, and conversations side by side.
