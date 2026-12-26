# Qlik Sense's own image and PDF exports have the pictures in messages

_Requires Chatbox.qs 1.2.4 or later._

## What changed

This is about Qlik Sense's own exports: **Download as... → Image** and **PDF**, and **Download sheet as PDF**.

Qlik Sense makes such a file as soon as the object says that it is drawn. The object said so before the pictures in its
messages had loaded. So a photo or a screenshot was often missing, with an empty line in its place, and a profile picture
could be missing as well.

The object now waits for the pictures that can be seen in the file, for two seconds at the most.

**If a picture is still missing**, the server could not load it in that time. Qlik Sense draws these files on the server,
so it is the server that has to reach the picture, not the reader's computer. There are two ways around that:

- **Put the picture in a content library** on the same Qlik Sense server, and use that address in the message.
- **Use Export conversation…** instead. It loads the pictures in the reader's own browser, and waits for up to half a
  minute.

Where the server cannot reach a picture at all, for example because it has no access to the internet, an export that would
show it takes up to two seconds longer than before.

## What it does not change

- **What else is in the file.** It is still one picture of the object, from the first message on screen, and a long
  conversation is cut where the picture ends.
- **The sheet.** An object on a sheet shows its messages at once, and each picture as soon as it has loaded.
- **Snapshots in a story.** They are shown at once as well.
- **Export conversation…**, which always waited for the pictures.

There is no setting for this.

---

## Notes for the publishing pass — remove before publishing

- No issue: found while trying large pictures in Qlik Sense for 1.2.3.
- The version gate assumes that this ships in the first release after 1.2.3; check the open release-please pull request's
  title.
- Proposed page: Usage → Copying and exporting, under **Image and PDF exports**, as an item in the list, in the 1.2 line.
  By then the page may say that these exports have a picture only if it has loaded in time, from the draft _Pictures in
  messages are in PNG and HTML exports_. That stays true for 1.2.3 and earlier.
- A Troubleshooting entry, "A picture is missing in Qlik Sense's own export", could hold the two ways around it.
- Why two seconds: Qlik's own articles say that the printing service gives up after 10 seconds unless it is set up
  otherwise, and the reader then gets an error and no file. On the test server an export takes 3 to 6 seconds.
- With 1.2.3, of ten images of one object in Qlik Sense Enterprise on Windows May 2026, eight had neither of two photos of
  1,230 pixels in a content library, and two had only the first.
- Checked on a test page that draws the object with the calls that Qlik Sense makes, in Chrome and in Safari's engine.
  Pictures that took 0.3 to 1.7 seconds were there each time, in messages, tables, avatars, and conversations side by side.
  For one that took 5 seconds, and one that never came, the page went on after 2.0 seconds.
- Tried in Qlik Sense Enterprise on Windows May 2026 too, in Chrome. Both photos were in each of ten images and five PDFs
  of the same object. The photo that could be seen was also in an image from the object's menu and in the PDF of the whole
  sheet. Beside a picture whose server never answers and one that does not exist, both photos were in five of five
  images. Those took 3.3 seconds, as long as without pictures.
