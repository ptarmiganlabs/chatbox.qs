<!--
Published in ptarmiganlabs/chatbox.qs-docs#42, into the site's preview branch. Goran approved the
pages on the pull request's own preview on 2026-12-18. The v0.6, v1.0 and v1.1 lines got the same text.
Pages: Usage, a new section "The person who is signed in" under "Two-sided layout", and that layout's
first rule; Reference, the Own participant row; Troubleshooting, a new section "Own participant does
nothing".
Differences from the draft: no version gate, because it corrects published advice; no load script
example, only the two fields named; the page says that the setting's description "may suggest"
=OSUser(), because releases up to 1.1.0 do. The page does not say that Qlik Cloud is untested for these
expressions, nor that =OSUser() alone works where the field holds that whole text.
The expressions were not tried with Chatbox.qs 0.6.
-->

# Own participant needs a name, and `=OSUser()` alone does not give one

_Applies to every released version. This corrects the advice that `=OSUser()` works as **Own
participant**._

## What changed

**Appearance → Own participant** puts one person on the right in every conversation they are part of. It
is compared with the names in the messages, so it must be **the same text as in the participant
dimension**, such as `Anna Berg`. Upper and lower case do not matter, nor do spaces typed before or after it in the
setting.

The panel and this site suggested `=OSUser()` for "the person who is signed in". On client-managed Qlik
Sense that gives a text like this, which is nobody's name:

```text
UserDirectory=CORP; UserId=anna.berg
```

Nobody matches it, so the setting does nothing. There is no message: the automatic rules decide the
sides, as if the box were empty. `=OSUser()` alone works only where the participant field itself holds
that whole text, directory included.

The setting's description in the panel now says this.

## How to put the person who is signed in on the right

Load each person's user id beside their name. Here the participant dimension is `Author`:

```qlik
People:
LOAD
    Author,
    UserId
FROM [lib://Data/people.qvd] (qvd);
```

Then use one of these.

**Message metadata → Own message (1/0)** is the surest. It answers for every message, so nothing is
guessed:

```qlik
Lower(Only([UserId])) = Lower(SubField(OSUser(), 'UserId=', 2))
```

The reader's own messages go right and everyone else's go left, also in conversations the reader is not
part of.

**Appearance → Own participant** can look the name up instead:

```qlik
=Only({1<UserId={"$(=SubField(OSUser(), 'UserId=', 2))"}>} Author)
```

The reader goes right in their own conversations. A conversation they are not part of still follows the
automatic rules, so one of two other people can be on the right there.

## To check it

Put the expression in a KPI or a text object. It must show the name exactly as a filter pane on the
participant field shows it. A dash means that no user id matched, or that several names did.

## What it does not change

- **How the sides are decided.** Only the description in the panel is new; an object that works today
  goes on working.
- **A name typed into the box**, which works as before.
- **Own message (1/0)** still outranks **Own participant**.

---

## Notes for the publishing pass — remove before publishing

- The site repeats the old advice on every version line, v0.6, v1.0 and v1.1: the **Own participant** row
  in `reference/index.md`, and the first rule under the two-sided layout in `usage/index.md`. All of them
  need the correction. Only the panel's new description is tied to a release.
- Target page proposal: the two expressions on the usage page, under the two-sided layout; one line in
  troubleshooting, "Own participant does nothing".
- Both expressions were tested on 18 December 2026 in Qlik Sense November 2026, with Chatbox.qs 1.0.1 and
  1.1.0, signed in as a user whose id is in the data. Not tested on Qlik Cloud, where `OSUser()` may give
  another text.
- The developer guide PDF (page 11) says the panel's help mentions `=OSUser()`. That is true up to 1.1.0.
