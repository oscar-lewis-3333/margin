# Bundled libraries

Margin loads these from its own folder, so that it contacts no one except the
explanation provider you choose. They are unmodified copies of the published
npm packages, with each package's own licence kept beside it.

| Library | Version | Folder | Licence | Used for |
|---|---|---|---|---|
| PDF.js (`pdfjs-dist`), legacy build | 6.5.438 | `pdfjs-dist-6.5.438-legacy/` | Apache-2.0 (`LICENSE`; the files in `cmaps/`, `standard_fonts/`, `wasm/` and `iccs/` carry their own) | showing PDFs and reading their text |
| KaTeX (`katex`) | 0.19.1 | `katex-0.19.1/` | MIT (`LICENSE`) | typesetting maths in explanations |

The version is part of each folder's name. The page refers to the folders in
one place, the `PDFJS_DIR` and `KATEX_DIR` lines near the top of `index.html`.

Only the files Margin uses are copied:

- PDF.js, from the package's `legacy/` folder (its `build/` and `web/`; the
  modern build starts only in the newest browsers): `build/pdf.min.mjs`, `build/pdf.worker.min.mjs`, `web/pdf_viewer.mjs`,
  `web/pdf_viewer.css` and the `web/images/` it refers to, and the `cmaps/`,
  `standard_fonts/`, `wasm/` and `iccs/` folders PDF.js reads for some documents.
- KaTeX: `dist/katex.mjs`, `dist/katex.min.css` and `dist/fonts/`.

`pdfjs-dist-…-legacy/data-files.json` is not from the package: `node tools/stamp.mjs` writes it, listing the files in `cmaps/`, `iccs/`, `standard_fonts/` and `wasm/`. The page asks the service worker to keep them (about 4 MB, once) so PDFs that need them open offline.

## Updating a library

1. `npm pack pdfjs-dist@<version>` (or `katex@<version>`) in an empty folder
   and unpack it.
2. Copy the files listed above into a new folder named with the new version
   (and `-legacy` for PDF.js, taking `build/` and `web/` from `legacy/`),
   and move the old folder out of the project.
3. Change `PDFJS_DIR` or `KATEX_DIR` in `index.html` and this table.
4. Run `node tools/stamp.mjs` and the browser tests.
