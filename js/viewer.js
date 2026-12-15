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

// The printed area of a page element on screen. PDF.js draws a border around
// each page, so positions are measured from inside it.
export function pageInnerBox(pageEl) {
  const r = pageEl.getBoundingClientRect();
  return {
    left: r.left + pageEl.clientLeft,
    top: r.top + pageEl.clientTop,
    width: pageEl.clientWidth,
    height: pageEl.clientHeight,
    right: r.left + pageEl.clientLeft + pageEl.clientWidth,
    bottom: r.top + pageEl.clientTop + pageEl.clientHeight,
  };
}

// onPageDrawn(pageNumber): a page has just been drawn (PDF.js empties a page's
// element when it redraws it, so anything added to it must be added again).
export function createViewer(container, { onScale, onPage, onPageDrawn } = {}) {
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const pdfViewer = new PDFViewer({ container, eventBus, linkService });
  linkService.setViewer(pdfViewer);

  let doc = null;
  let task = null;

  eventBus.on("pagesinit", () => {
    pdfViewer.currentScaleValue = "page-width";
  });
  eventBus.on("scalechanging", (e) => onScale?.(e.scale));
  eventBus.on("pagechanging", (e) => onPage?.(e.pageNumber, pdfViewer.pagesCount));
  eventBus.on("pagerendered", (e) => onPageDrawn?.(e.pageNumber));

  // Keep "fit width" fitting when the window or the side panel changes size.
  let refitTimer = null;
  new ResizeObserver(() => {
    clearTimeout(refitTimer);
    refitTimer = setTimeout(() => {
      const value = pdfViewer.currentScaleValue;
      if (doc && (value === "page-width" || value === "auto" || value === "page-fit")) {
        pdfViewer.currentScaleValue = value;
      }
    }, 120);
  }).observe(container);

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

  // The text of one page (1-based) as lines: [{ text, h, y }]. h is the
  // tallest letter height on the line (used to recognise headings). y is how
  // far down the page the line's baseline sits, as a fraction (0 top, 1
  // bottom), or null on a rotated page.
  async function getPageLines(pageNumber) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const [, bottom, , top] = page.view;
    const upright = (page.rotate || 0) % 360 === 0 && top > bottom;
    const lines = [];
    let text = "";
    let h = 0;
    let y = null;
    for (const it of content.items) {
      text += it.str ?? "";
      if ((it.str || "").trim()) {
        if (it.height > h) h = it.height;
        if (y === null && upright && it.transform) y = 1 - (it.transform[5] - bottom) / (top - bottom);
      }
      if (it.hasEOL) {
        lines.push({ text, h, y });
        text = "";
        h = 0;
        y = null;
      }
    }
    if (text) lines.push({ text, h, y });
    return lines;
  }

  // A picture of part of a page, drawn fresh from the PDF so it is sharp at
  // any zoom. region: { x, y, w, h } as fractions of the page.
  // Returns { dataUrl, mime, base64, width, height }.
  async function captureRegion(pageNumber, region, maxSide = 1400) {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    // A little white space round the region: 6 points sideways, 4 up and down.
    const padX = 6 / base.width;
    const padY = 4 / base.height;
    const x0 = Math.max(0, region.x - padX);
    const y0 = Math.max(0, region.y - padY);
    const x1 = Math.min(1, region.x + region.w + padX);
    const y1 = Math.min(1, region.y + region.h + padY);
    const wide = (x1 - x0) * base.width;
    const tall = (y1 - y0) * base.height;
    const scale = Math.max(1, Math.min(3, maxSide / Math.max(wide, tall)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(wide * scale));
    canvas.height = Math.max(1, Math.ceil(tall * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff"; // PDF paper is white in both modes
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const viewport = page.getViewport({
      scale,
      offsetX: -x0 * base.width * scale,
      offsetY: -y0 * base.height * scale,
    });
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    return {
      dataUrl,
      mime: "image/jpeg",
      base64: dataUrl.slice(dataUrl.indexOf(",") + 1),
      width: canvas.width,
      height: canvas.height,
    };
  }

  // The whole page, small, with the region outlined in red: sent with a drawn
  // box on a page with little selectable text (handwritten notes, scans), so
  // the model can see what is written round a sketch.
  async function capturePage(pageNumber, region, maxSide = 1100) {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, maxSide / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    ctx.strokeStyle = "#e00000"; // drawn on the picture sent to the model, not on screen
    ctx.lineWidth = Math.max(3, Math.round(canvas.width / 250));
    ctx.strokeRect(region.x * canvas.width, region.y * canvas.height, region.w * canvas.width, region.h * canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    return { dataUrl, mime: "image/jpeg", base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: canvas.width, height: canvas.height };
  }

  function zoomBy(factor) {
    if (!doc) return;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pdfViewer.currentScale * factor));
    pdfViewer.currentScaleValue = String(Math.round(next * 100) / 100);
  }

  // Scroll to a passage and flash it. anchor: { page, marks: [{x, y, w, h}] }
  // with positions as fractions of the page, so it works at any zoom.
  function showPassage(anchor) {
    const pageEl = container.querySelector(`.page[data-page-number="${anchor.page}"]`);
    if (!pageEl || !anchor.marks.length) return;
    const pageBox = pageInnerBox(pageEl);
    const boxTop = container.getBoundingClientRect().top;
    const top = Math.min(...anchor.marks.map((m) => m.y));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({
      top: container.scrollTop + (pageBox.top - boxTop) + top * pageBox.height - container.clientHeight / 3,
      behavior: still ? "auto" : "smooth",
    });
    for (const old of container.querySelectorAll(".passage-flash")) old.remove();
    for (const m of anchor.marks) {
      const mark = document.createElement("div");
      mark.className = "passage-flash";
      mark.style.cssText =
        `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%`;
      pageEl.append(mark);
      setTimeout(() => mark.remove(), 2200);
    }
  }

  return {
    open,
    getPageLines,
    captureRegion,
    capturePage,
    pageCount: () => (doc ? doc.numPages : 0),
    showPassage,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    fitWidth: () => { if (doc) pdfViewer.currentScaleValue = "page-width"; },
    hasDocument: () => !!doc,
  };
}
