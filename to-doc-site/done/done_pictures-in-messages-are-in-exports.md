<!--
Published in ptarmiganlabs/chatbox.qs-docs#58, into the site's preview branch. Goran approved the pages on the preview on
2026-12-26. The v1.2, v1.1 and v1.0 lines.
Pages, in v1.2: Copying and exporting, a section "Pictures in messages" with a picture, the table and a 1.2.3 gate, and
what follows from it under "PNG", "HTML", "How it looks", "What the corner says" and "Image and PDF exports"; Using
Chatbox.qs, a section "Pictures in a message"; Reference, where Message body links to it. Troubleshooting, in all three
lines: "Pictures in messages are missing in an export".
Corrected on the way: an avatar that cannot be copied is initials in every format. The page said only in a PNG.
Added: a space in a picture's address is written as %20. Without that, the message shows the text and no picture.
Left out: how an address looks behind a virtual proxy prefix, which was not checked on a server; and "What it does not
change", but for Qlik Sense's own exports and pictures that move.
The picture was made by the export code of 1.2.3 on a test page: invented people and numbers, in the font of Qlik Sense.
-->

# Pictures in messages are in PNG and HTML exports

_Requires Chatbox.qs 1.2.3 or later._

## What changed

With **Behaviour → Message body** set to **Markdown**, a message can show pictures, such as a screenshot or a photo of
a product. The sheet and a PDF showed them, but the other files made with **Export conversation…** did not always:

- A **PNG** had none of them. It had a broken-picture icon with the description in the place of each picture, and often
  a long empty part at its end.
- An **HTML** file only had the address of each picture. A picture in a content library was missing when the file was
  opened from a disk or from an e-mail, since its address, such as `/content/Default/sales.png`, only works on the Qlik
  Sense server.

Both now have the pictures inside them, each no wider than its message. Whoever gets the file sees them, also without
access to Qlik Sense.

### On slides

On a **Slide-sized, 16:9** image, a picture takes up two thirds of the height of the slide at the most. A screenshot from
a phone is therefore whole on one slide. A picture more than three times as tall as it is wide would be too narrow to
read that way. It keeps its width, and continues on the next slide.

### When a picture cannot be copied

A PNG or an HTML file has to hold a copy of every picture. A website decides whether other pages may copy the pictures
it has. When a picture cannot be copied:

- A **PNG** has a box with its description, such as **Picture: Sales by region**.
- An **HTML** file links to the picture on that website. Whoever opens the file sees it if their browser can reach the
  website.

The corner of the object then says how many there are:

> Saved 12 messages as an image. 1 picture could not be included.

> Saved 12 messages as HTML. 1 picture is linked, not included.

| Where the picture is                                              | In a PNG                   | In an HTML file |
| ----------------------------------------------------------------- | -------------------------- | --------------- |
| On the Qlik Sense server, for example in a content library        | Included                   | Included        |
| On another website that lets other pages copy its pictures        | Included                   | Included        |
| On another website that does not                                  | A box with its description | Linked          |
| On a website that wants its own sign-in, or takes long to respond | A box with its description | Linked          |

A picture that is no longer on the Qlik Sense server is a box with its description in both.

There are three ways to get such a picture into an export:

- **Put it in a content library** on the same Qlik Sense server, and use that address in the message.
- **Ask whoever runs the website to allow it** for the address of your Qlik Sense server. The name for this is CORS, and
  the header that the website has to send is `Access-Control-Allow-Origin`.
- **Export a PDF instead.** It shows the same pictures as the sheet, wherever they come from.

A conversation with many large photos takes longer to export. After about half a minute, the pictures that have not
arrived yet are left out or linked, and counted in the corner.

### How large an HTML file gets

The file holds a picture once for every message that shows it. A large photo or screenshot is made smaller, to 2,560
pixels wide, which leaves room to zoom in on it. When there are many, they are made smaller than that. A file with dozens
of photos can still be tens of megabytes, so look at its size before you send it by e-mail.

### Avatars that were initials in an export

Some avatars were on the sheet, but initials in an exported PDF, PNG or HTML file. It happened with pictures in Amazon S3,
and other storage that is set up like it, even when copying was allowed. Those avatars are now in the export too.

## What it does not change

- **PDF files** already had the pictures in messages.
- **The sheet** already had the pictures. That large ones fit their message there is new in the same version: see _Large
  pictures fit their message_.
- **Qlik Sense's own Download as...** has a picture only if it has loaded by the time Qlik Sense draws the file. A large
  photo can be missing there. **Export conversation…** waits for the pictures.
- **Plain text messages.** With **Message body** set to **Plain text**, a picture is shown as it was typed.
- **An animated picture** does not move in a PNG. It shows its first frame. In an HTML file it moves, unless it was large
  enough to be made smaller.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while checking tables in exports for 1.2.2.
- The version gate assumes that this ships in the first release after 1.2.2; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **PNG** and **HTML**, in the 1.2 line. A Troubleshooting entry,
  "Pictures in messages are missing in an export", fits 1.0, 1.1 and 1.2. Up to 1.2.2 every picture is missing in a PNG,
  and in an HTML file those on the Qlik Sense server. After that only those that cannot be copied are.
- The two new sentences in the corner belong in the list of what the corner says, on the same page.
- The site does not say yet that a Markdown message can show pictures. Usage, under **The body**, could say so, with an
  example such as `![Sales by region](/content/Default/sales.png)`. Such an address works where the address of Qlik Sense
  has no virtual proxy prefix in it. With one, the prefix comes before `/content`: check that on a server first.
- The 1.2 page says that an avatar is initials in a PNG when its site does not allow copying. That goes for all three
  formats: correct it in the same pass.
- A picture helps here: the same slide with a phone screenshot in 1.2.2 and now.
- Checked with a test page that makes real exports in Chrome and in Safari's engine, at 100%, 125% and 200%: JPEG, PNG,
  WebP, AVIF, GIF and SVG; pictures in lists, tables, quotes and links; twelve photos of 12 megapixels each, 0.9 seconds;
  300 pictures, 12 seconds. Each row of the table above was tried as well, with a server that stands in for each kind of
  website.
- HTML files were opened from a disk, in both engines: twelve such photos make a file of 34 MB in 0.6 seconds, and 120 of
  them one of 58 MB in 2.5 seconds.
- Both were tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome, with pictures from two content libraries,
  one of them with a space in its name, and one picture that is gone. PNG: one tall image, slides, and conversations side
  by side. HTML: also with a picture from a website that allows copying and one from a website that does not.
- Qlik Sense's own **Download as...** was tried there with two photos of 1,230 pixels in a content library. Of ten images
  of the same object, eight had neither photo and two had only the first. The icons and logos were there.
