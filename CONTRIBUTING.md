# Contributing

Thank you for helping. Margin is an early version under active development,
so please open an issue to discuss a larger change before starting on it.

## The ground rules

- **Plain files, no build step.** The app is HTML, CSS and JavaScript modules
  that run as they are. Do not add a bundler, a framework or a package manager
  to the app itself.
- **No new libraries without discussion.** The only libraries are PDF.js and
  KaTeX, bundled in `vendor/` (see `vendor/README.md`).
- **No server.** Everything runs in the reader's browser. Providers are called
  directly from the browser; if a provider cannot be called that way, it is
  not added through a proxy.
- **Keys stay in the browser.** Never write a key into a file, a log, a test
  or an error message.
- **Plain English for people.** Every message a user sees is a plain sentence,
  including errors. Technical detail goes under "Technical details", with
  links and identifiers removed (see `js/providers/errors.js`).
- **Comments, not docstrings.** Short `//` comments that say why.

## Running it

```sh
python3 -m http.server 8765
```

Open <http://localhost:8765/>. Useful address switches while developing:

| Address | What it does |
|---|---|
| `?mock=1` | Practice mode: canned answers, no key, nothing sent |
| `?mock=rate`, `?mock=key`, `?mock=busy`, `?mock=network`, `?mock=blocked`, `?mock=empty` | Practice mode that fails in that way |
| `?mock=slow`, `?mock=stuck`, `?mock=hang` | A slow answer; a "Think harder" that never starts; an ordinary answer that never arrives |
| `?mock=cutoff`, `?mock=long`, `?mock=refused` | Answers that break off half-way: a lost connection; the length limit; a refusal part-way |
| `?timing=1` | Timing and what was sent, on each card |

Settings › More settings › Testing has the same timing switch, plus model comparison.

## Before every commit: stamp the version

Browsers (Safari especially) keep old copies of scripts. To make sure they
never mix old and new files, every script is loaded with the app's version in
its address. After changing any file the app serves, run:

```sh
node tools/stamp.mjs
```

This sets a new version, the list of scripts and a fingerprint of every served
file, at the top of `index.html`. `node tools/stamp.mjs --check` reports
whether a file changed since the last stamp.

**Turn on the git hook once, in your copy of the repository,** so that a
commit is refused if you forget:

```sh
git config core.hooksPath tools/hooks
```

The hook (`tools/hooks/pre-commit`) runs the check. Node.js is needed for both.

## Checking your change

There is no automated browser test suite in the repository yet. Before
opening a pull request, please:

1. Run `node tools/stamp.mjs --check`.
2. Try the change in Chrome and in Safari (or another WebKit browser), in light
   and in dark mode, with practice mode (`?mock=1`) and, if it touches a
   provider, with a real key.
3. If you changed the wording of the instructions sent to the model, run
   `node tests/check_voice.mjs`. It fails if a recorded answer in
   `tests/highlights.md` talks about "the passage" instead of teaching the idea.

## Where things are

| Path | What it holds |
|---|---|
| `index.html` | The page, the app's name (`APP_NAME`), the version stamp, the library folders |
| `css/style.css` | All styles. Every colour is in the light and dark blocks at the top |
| `js/app.js` | Opening PDFs, highlights, cards, asking the model, notes |
| `js/viewer.js` | PDF.js: showing pages, reading text, taking pictures of regions |
| `js/boxselect.js`, `js/reading.js` | Draw a box; reading several pages, in parts when they are too many for one request |
| `js/thumbs.js` | The page thumbnails at the left edge |
| `js/doctext.js`, `js/context.js` | Reading the whole document; choosing the earlier text and cited results to send |
| `js/prompt.js` | The instructions sent to the model, for each mode |
| `js/math.js` | Finding and typesetting maths in answers |
| `js/sidebar.js`, `js/chatview.js`, `js/welcome.js`, `js/settings.js` | The side panel, the chat under an explanation, the start screen, Settings |
| `js/store.js`, `js/notes.js` | Saved notes and answers (in the browser), markers, export |
| `js/recent.js`, `js/recentview.js` | Recent PDFs: the list, each one's place and copy; the rows that show them |
| `js/sample.js`, `js/sampleguide.js`, `js/sampleanswers.js` | The sample without a key: which recorded explanation a highlight gets; showing it; the recordings, word for word |
| `js/menu.js` | What the menus behind an arrow share: how they close |
| `js/providers/` | One file per provider, plus shared helpers |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installing the app and opening it offline |
| `sample/` | The sample PDF, written for the project. If its words or their places change, its explanations must be recorded again; if only its bytes do, put their digest in `SAMPLE.bytes` (`js/sample.js`) so that notes on it are still found |
| `tools/` | The version stamp and the git hook |
| `vendor/` | PDF.js and KaTeX, unmodified, with their licences |

## Changing the app's name

The name people see is set in one place: the `window.APP_NAME = "..."` line
near the top of `index.html`. Change it there and run `node tools/stamp.mjs`,
which copies it into the page title and `manifest.webmanifest`. Names used
inside the browser's storage (`margin.key.gemini`, the `margin` database, the
`margin-pdfs` cache) are internal labels; changing them would lose people's
saved keys, notes and recent PDFs.

## Adding a provider

A provider is one file in `js/providers/` that exports an object with the
same shape as the others. `js/providers/index.js` describes every field at
the top; `groq.js` and `openai.js` are short examples to copy.

1. **Read the provider's current documentation first,** not memory. You need:
   the request address and format, how the key is sent, streaming, picture
   input, model names that are current, reasoning or "thinking" settings,
   the error format, rate limits on any free tier, and what the provider says
   it does with what is sent.
2. **Check that a browser may call it directly.** Send a request with a
   made-up key from a page on `localhost` and confirm that the reply arrives
   (an "invalid key" error is fine) rather than a CORS failure. If it does not
   allow browser calls, stop: do not add a proxy.
3. **Create `js/providers/<name>.js`.** If the provider uses the common "chat
   completions" format, `chat.js` does the work (as in `groq.js`); otherwise
   use `sse.js` for streaming (as in `anthropic.js`). The object needs:
   - `id`, `name`, `free`, `needsKey`, `keyUrl`, `keyHelp`, `summary`, `privacy`
     (one sentence, from the provider's own documentation);
   - `models`: the options, the default first, each with `image` (can it read
     pictures) and `contextChars` (how much earlier text to send; keep it
     within any free-tier limit);
   - `deepLabel`: the model "Think harder" uses by default, and `deepModels`:
     the choices for it in Settings, recommended first (`explain` gets the
     chosen one as `deepVariant`);
   - `explain(...)`: sends the request (with a chat's `turns` after the user
     message, when given), calls `onText` as text arrives, falls
     back to a non-streamed request if the stream cannot be read, and returns
     `{ text, model, thinking, streamed }`;
   - `testKey(key, signal)`: the cheapest call that proves the key works.
4. **Turn failures into the shared kinds** in `errors.js` (`key`, `rate`,
   `cap`, `credit`, `access`, `busy`, `model`, `toolarge`, `blocked`, ...) so
   people get the same plain messages for every provider. A refusal because of
   money or permissions is not a refusal of the content.
5. **Add it to `PROVIDERS`** in `js/providers/index.js` (free ones first).
   Settings, the provider list and the Privacy window pick it up from there.
6. **Run `node tools/stamp.mjs`** (a new file must be added to the script list).
7. **Try it** with a made-up key (you should see "didn't accept your key"), with
   a real key, with "Think harder", and with a drawn box if its models read
   pictures. Ordinary explanations should finish within about six seconds; use
   Settings › More settings › Testing › Compare models to time each model.

## Licence

By contributing you agree that your contribution is released under the MIT
licence in [LICENSE](LICENSE).
