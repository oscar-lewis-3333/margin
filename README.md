# Margin

> **Early version, under active development.** Things will change, including
> the name ("Margin" is a placeholder) and how saved notes work. Expect rough
> edges, and please report them.

**Highlight a passage in a PDF and a short explanation appears beside it.**
Margin is a PDF reader for technical documents (papers, lecture notes,
textbooks) that explains what you are reading, especially the mathematics, in
a few plain sentences.

_(A short screen recording will go here.)_

## What sets it apart

- **Try it before you sign up for anything.** The sample PDF needs no key:
  highlight a sentence in it and an explanation, recorded from a real answer,
  appears at once.
- **Nothing to install.** It runs in your web browser, from a web page. No
  account with us, no download, no server of ours in between.
- **A free key in about a minute.** It works with Google Gemini's free tier:
  the start screen walks you through getting a key in three steps. Paid
  providers work too, with your own key.
- **Answers in about a second.** The first words of an explanation usually
  appear about a second after you finish highlighting, and the whole answer
  within a few seconds. Nothing to click: highlight, and read.
- **Explanations that teach.** Each one starts from the crux of the idea and
  builds intuition outward from it, at the level you describe ("a first-year
  physics student", "a working statistician"). It does not describe the text
  back to you. Four kinds: *Intuition*, *Define the terms*, *Why is this
  step true*, and *Test it in Python*, which gives a short program that
  checks a formula or result with concrete numbers (or in MATLAB, Julia, R,
  Mathematica, C++ or Java, chosen in Settings; one note can test the same
  result in several languages).
  *Summary* shortens what a writer says, for an email, article, essay or
  page of maths: a page becomes two or three sentences, with the key formula.
  *Convert to LaTeX* gives copyable LaTeX source for printed or handwritten
  maths.
  A "Think harder" button asks a stronger model when you want more. Both
  models can be chosen in Settings, under More settings.
  Explanations can be written in any language you choose in Settings, while
  formulas and code stay as they are.
- **Ask back.** Press "Ask a follow-up" under any explanation to talk it
  through ("what do you mean by window?", "so is it just an average?"). The
  model follows on from what it said, with the same lines and document in
  view. Each explanation has its own chat, saved with its note.
- **Taught your way.** Choose a teaching style in Settings: everyday
  analogies, a picture to hold in your head, rigorous, step by step, a worked
  example first, or a question at the end to check you followed. Or describe
  your own in a sentence.
- **Notes you can come back to.** Each highlight or box becomes a note with a
  short name written by the model. Notes fold down to their names; open one
  and each kind of explanation is its own fold, asked the first time you open
  it and kept afterwards. Delete a note with the × in its corner, or click it
  and press Ctrl+X (⌘X on a Mac). Deleted something by mistake? Press Undo,
  or Ctrl+Z (⌘Z on a Mac).
- **Pick up where you left off.** The start screen lists the PDFs you opened
  lately. One click reopens one at the same page, with its notes. With a PDF
  open, the small arrow beside Open PDF lists the others.
- **Find your page.** Rest the pointer at the left edge of the PDF (or press
  the small tab there) for thumbnails of every page, and click one to go to it.
- **Whole documents, handwritten too.** Draw a box across as many pages as
  you like: zoom out with Ctrl and the mouse wheel, or drag on to the top or
  bottom edge and the PDF scrolls. A box too long for one request is read in
  parts, which takes one request for each part.
- **Built for maths.** It sends a picture of the lines along with their text,
  so formulas that come out garbled when copied from a PDF are still read
  correctly. You can draw a box round an equation, a figure, or part of a
  scanned page and ask about that alone. When the lines refer to an earlier
  result ("by Lemma 2.2", "using (3.1)"), the explanation is given that
  result's actual statement from the document. Answers are typeset with
  proper mathematical notation.

It also keeps your explanations as notes beside the passages, brings them back
when you open the same PDF again, works in light and dark mode, on tablets and
narrow screens, largely by keyboard, and offline once opened (explanations
themselves need the internet, except those recorded for the sample PDF).

## Using it

**On the web:** open `https://<your-username>.github.io/<repository>/` _(the
address will be added here once the site is published)_.

1. Press **Try the sample PDF** and highlight a sentence. Its explanation
   appears in the panel on the right. For an equation or a figure, press
   **Draw a box** and drag round it. No key is needed: these explanations were
   recorded from Claude Haiku 5.5, and each one says so.
2. For your own PDFs you need a key. The start screen, or **Get a free key**
   under any explanation, takes you through three steps to a free Google
   Gemini key. Or press **Use my own key** to choose another provider.
3. Open your own PDF (or drop it onto the page) and highlight away.

Settings lets you choose the provider, describe who the explanations are for,
and turn off automatic explanations (a highlight then waits for you to press
Explain).

### Providers

| Provider | Cost | Notes |
|---|---|---|
| Google Gemini | Free tier | Recommended. Reads pictures, so equations and Draw a box work best. |
| Groq | Free plan | Very fast, but text only, and its free limits allow little surrounding text. |
| Anthropic Claude | Your own paid account | Reads pictures. |
| OpenAI | Your own paid account | Reads pictures. |
| OpenRouter | Your own account with credit | One key for many paid models; its free models are slow and limited. |

Every provider is called directly from your browser.

## Privacy

- **What is sent:** when you ask for an explanation, the lines you highlighted
  or boxed, a picture of them (of each page, for a box or Summary over
  several), text from earlier in the same document, and your "Explain it for"
  description and teaching style. A follow-up question sends those again, with the question, the
  explanation and that chat so far. The PDF file itself is never uploaded.
- **Who receives it:** only the provider you chose, directly from your browser.
  Margin has no server, and its authors receive nothing. All of the app's own
  files, including the PDF and maths libraries, come from the same place as
  the page.
- **Free tiers may learn from what you send.** Google's free tier, for
  example, uses what you send to improve its products. Do not use a free
  service for confidential documents. The app's Privacy window lists each
  provider's own position.
- **Your keys** are stored in your browser only, and each is sent only to the
  provider it belongs to. Anyone who uses that browser on that computer could
  read them.
- **Recent PDFs:** your browser keeps copies of up to 10 PDFs you opened
  recently, with their names and your page, so that you can go back to them.
  They are never sent anywhere. The names show as soon as Margin opens, and
  anyone using that browser could open the copies. Remove one with its ×, or
  turn this off in Settings, under More settings › While reading.
- **Saved notes** are kept in your browser only and never sent anywhere.
  Clearing the browser's data deletes them, and some browsers (Safari among
  them) may delete them after some weeks without a visit. Use **More › Export
  notes** to keep a copy (it includes the chats).
- **Paid keys:** set a monthly spending limit in the provider's account.

## Running it on your own computer

You need any simple web server; the app cannot be opened straight from the
file (browsers block its modules there). With Python, which macOS includes:

```sh
cd path/to/this/folder
python3 -m http.server 8765
```

Then open <http://localhost:8765/>. Add `?mock=1` to the address for practice
mode: sample answers, no key, nothing sent anywhere.

There is no build step and nothing to install: the app is plain HTML, CSS and
JavaScript, with [PDF.js](https://mozilla.github.io/pdf.js/) and
[KaTeX](https://katex.org/) included in the `vendor/` folder.

## Limitations

- An early version: tested in Chrome and Safari on a Mac, in light and dark
  mode. Other browsers should work but have been tried less.
- A drag that starts in the margin, or ends off the page, may select nothing:
  drag from the first word to the last. Highlights of more than about eight
  pages can lose words from the pages furthest from where they end; Summary
  says so rather than summarise part of one. Draw a box has no such limit.
- Scanned PDFs have no text to highlight; use Draw a box.
- Notes belong to one browser and to the exact file; they do not sync, and an
  edited copy of a PDF starts with no notes.
- The paid providers have been tested less than Google Gemini and Groq.
- Answers come from AI models and can be wrong. Check anything that matters.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), including how to add a provider.

## Licence

MIT; see [LICENSE](LICENSE). The bundled PDF.js (Apache 2.0) and KaTeX (MIT)
keep their own licences, in `vendor/`.
