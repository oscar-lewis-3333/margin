// PDF viewer: wraps PDF.js so the rest of the app never touches it directly.
import * as pdfjsLib from "pdfjs";

// The PDF.js viewer component reads the core library from a global.
globalThis.pdfjsLib = pdfjsLib;
const { EventBus, PDFViewer, PDFLinkService } = await import("pdfjs-viewer");

// Folder of the pinned PDF.js package, worked out from the import map.
const PDFJS_BASE = new URL("../", import.meta.resolve("pdfjs")).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = import.meta.resolve("pdfjs-worker");

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
const ZOOM_STEP = 1.15;

export function createViewer(container, { onScale, onPage } = {}) {
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const pdfViewer = new PDFViewer({ container, eventBus, linkService });
  linkService.setViewer(pdfViewer);

  let doc = null;
  let task = null;
  let pageTexts = new Map();

  eventBus.on("pagesinit", () => {
    pdfViewer.currentScaleValue = "page-width";
  });
  eventBus.on("scalechanging", (e) => onScale?.(e.scale));
  eventBus.on("pagechanging", (e) => onPage?.(e.pageNumber, pdfViewer.pagesCount));

  // Keep "fit width" fitting when the window changes size.
  window.addEventListener("resize", () => {
    const value = pdfViewer.currentScaleValue;
    if (doc && (value === "page-width" || value === "auto" || value === "page-fit")) {
      pdfViewer.currentScaleValue = value;
    }
  });

  // data: ArrayBuffer of the PDF file. Throws an Error with a plain-English message.
  async function open(data) {
    const newTask = pdfjsLib.getDocument({
      data,
      cMapUrl: PDFJS_BASE + "cmaps/",
      cMapPacked: true,
      standardFontDataUrl: PDFJS_BASE + "standard_fonts/",
      wasmUrl: PDFJS_BASE + "wasm/",
      iccUrl: PDFJS_BASE + "iccs/",
    });
    // Part 1 does not ask for passwords; say so instead of showing a browser prompt.
    newTask.onPassword = () => {
      newTask.destroy();
    };
    let newDoc;
    try {
      newDoc = await newTask.promise;
    } catch (err) {
      throw new Error(openErrorMessage(err));
    }
    const oldTask = task;
    task = newTask;
    doc = newDoc;
    pageTexts = new Map();
    pdfViewer.setDocument(doc);
    linkService.setDocument(doc, null);
    onPage?.(1, doc.numPages);
    if (oldTask) oldTask.destroy();
    return doc.numPages;
  }

  function openErrorMessage(err) {
    const name = err?.name || "";
    if (name === "PasswordException" || /destroyed/i.test(err?.message || "")) {
      return "This PDF is locked with a password, so it can't be opened here yet.";
    }
    if (name === "InvalidPDFException") {
      return "That file doesn't look like a PDF, or it is damaged. Try another file.";
    }
    return "That PDF couldn't be opened. Try another file.";
  }

  // Plain text of one page (1-based), read from the PDF's text layer.
  async function getPageText(pageNumber) {
    if (!doc) return "";
    if (!pageTexts.has(pageNumber)) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((it) => (it.str ?? "") + (it.hasEOL ? "\n" : "")).join("");
      pageTexts.set(pageNumber, text);
    }
    return pageTexts.get(pageNumber);
  }

  async function getPagesText(first, last) {
    const parts = [];
    for (let n = first; n <= last; n++) parts.push(await getPageText(n));
    return parts.join("\n");
  }

  function zoomBy(factor) {
    if (!doc) return;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pdfViewer.currentScale * factor));
    pdfViewer.currentScaleValue = String(Math.round(next * 100) / 100);
  }

  return {
    open,
    getPagesText,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    fitWidth: () => { if (doc) pdfViewer.currentScaleValue = "page-width"; },
    hasDocument: () => !!doc,
  };
}
