// PDF viewer: wraps PDF.js so the rest of the app never touches it directly.
import * as pdfjsLib from "pdfjs";
import { regionScale } from "./scale.js";
import { onlyText } from "./ink.js";
import { nearestBox } from "./nearest.js";

// The PDF.js viewer component reads the core library from a global.
globalThis.pdfjsLib = pdfjsLib;
const { EventBus, PDFViewer, PDFLinkService, LinkTarget } = await import("pdfjs-viewer");

// Folder of the pinned PDF.js package, worked out from the import map.
const PDFJS_BASE = new URL("../", import.meta.resolve("pdfjs")).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = import.meta.resolve("pdfjs-worker");

const MIN_SCALE = 0.1; // small enough to see many pages, to box them
const MAX_SCALE = 5;
const ZOOM_STEP = 1.15;
const DAMAGED = "That file doesn't look like a PDF, or it is damaged. Try another file.";
const PASSAGE_EDGE = 24;      // pixels kept to the left of a passage scrolled to
const STACKED = 4;            // pages shown in the picture of a box across pages
const BLANK_CHECK_SIDE = 400; // pixels: enough to see a line of pencil
const PRINT_CHECK_SIDE = 800; // and enough to tell a thin curve from the letters beside it
const { OPS } = pdfjsLib;
const PAINTS_IMAGE = new Set(Object.keys(OPS).filter((name) => /^paint.*image/i.test(name)).map((name) => OPS[name]));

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
// onPlace({ page, place }): the reader has moved. page: the one filling most of the screen; place: where to
// go back to, as PDF.js has it (the first page in sight, how far down it, and the zoom).
export function createViewer(container, { onScale, onPage, onPageDrawn, onPlace } = {}) {
  const eventBus = new EventBus();
  // A web link in the PDF opens in a new tab: in this one it would replace the
  // app and the open document. Links to pages inside the PDF still jump there.
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: "noopener noreferrer nofollow" });
  // Its editor off: it would paste a dropped picture onto the page, and stop words being highlighted.
  const pdfViewer = new PDFViewer({ container, eventBus, linkService, annotationEditorMode: pdfjsLib.AnnotationEditorType.DISABLE });
  linkService.setViewer(pdfViewer);

  let doc = null;
  let task = null;

  let start = null;    // where the open document was left, or null
  let settled = false; // its first positioning is over, or the reader has moved: what is seen now is their place
  function goToStart() {
    const { pageNumber, left, top, scale } = start || {};
    const known = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= pdfViewer.pagesCount && Number.isFinite(left) && Number.isFinite(top);
    if (known && scale >= MIN_SCALE * 100 && scale <= MAX_SCALE * 100) pdfViewer.currentScale = scale / 100;
    else pdfViewer.currentScaleValue = "page-width";
    if (known) pdfViewer.scrollPageIntoView({ pageNumber, destArray: [null, { name: "XYZ" }, left, top, null], allowNegativeOffset: true });
  }
  eventBus.on("pagesinit", goToStart);
  // PDF.js first takes every page to have the size and rotation of page 1. Once it knows better, the pages may have
  // shifted, or the place be elsewhere on its page.
  eventBus.on("pagesloaded", () => {
    if (start && !settled) goToStart();
    settled = true;
  });
  // Anywhere on the page: a press on a note or in the toolbar moves the PDF too.
  for (const type of ["pointerdown", "wheel", "keydown", "touchmove"]) {
    document.addEventListener(type, () => { if (doc) settled = true; }, { capture: true, passive: true });
  }
  // Being put back where they were is not a move: saved each time, its rounding would creep down the page.
  // On a page lying on its side, moving down the screen is moving along the page: PDF.js then changes left, not top.
  const down = (at) => (pdfViewer.getPageView(at.pageNumber - 1)?.viewport.rotation % 180 ? at.left : at.top);
  const atStart = (at) => start && at.pageNumber === start.pageNumber && at.scale === start.scale && Math.abs(down(at) - down(start)) < 3;
  eventBus.on("updateviewarea", ({ location: at }) => {
    if (!settled || !at || atStart(at)) return;
    start = null;
    onPlace?.({ page: pdfViewer.currentPageNumber, place: { pageNumber: at.pageNumber, left: at.left, top: at.top, scale: at.scale } });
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

  // Chrome and Edge lose a highlight begun just beside a line, and leave out the last words of one that runs on past the
  // end of its line. Here such a drag is taken to the words beside it. (Other browsers are left to do it their own way.)
  // drag: from is where the highlight begins, if that was in the blank; moved, because a mere click highlights nothing.
  let pressedAt = null;
  let drag = null;
  container.addEventListener("pointerdown", (e) => {
    pressedAt = [e.clientX, e.clientY];
    const words = !!navigator.userAgentData && e.pointerType === "mouse" && e.button === 0 && !e.shiftKey && e.target.closest(".textLayer");
    drag = words ? { from: blank(e.target) ? wordBeside(e) : null, moved: false } : null;
  }, true);
  document.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.moved ||= e.clientX !== pressedAt[0] || e.clientY !== pressedAt[1];
    const sel = document.getSelection();
    if (!drag.moved || !blank(e.target) || !(drag.from || (!sel.isCollapsed && inText(sel.anchorNode)))) return;
    const to = wordBeside(e);
    if (to) sel.setBaseAndExtent(...(drag.from || [sel.anchorNode, sel.anchorOffset]), ...to);
  });
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (!drag?.moved || !drag.from || !inText(sel.focusNode)) return;
    const [node, at] = drag.from;
    if (sel.anchorNode !== node || sel.anchorOffset !== at) sel.setBaseAndExtent(node, at, sel.focusNode, sel.focusOffset);
  });
  // A moment after the button is up, as the last change of the selection is told late; the next press may come first.
  for (const type of ["pointerup", "pointercancel"]) {
    document.addEventListener(type, () => {
      const over = drag;
      setTimeout(() => { if (drag === over) drag = null; });
    }, true);
  }
  const blank = (el) => el.matches?.(".textLayer, .endOfContent");
  const inText = (node) => node?.nodeType === Node.TEXT_NODE && !!node.parentElement?.closest(".textLayer") && container.contains(node);
  // The start or end of the line beside a point of the window, or null if there is none near it.
  function wordBeside({ target, clientX: x, clientY: y }) {
    const pieces = [...target.closest(".textLayer").querySelectorAll("span")].filter((s) => s.firstChild?.nodeType === Node.TEXT_NODE);
    const boxes = pieces.map((s) => s.getBoundingClientRect());
    const near = nearestBox(boxes, x, y);
    if (!near) return null;
    const text = pieces[near.i].firstChild;
    const { top, bottom } = boxes[near.i];
    if (near.side === "over") return wordAt(x, (top + bottom) / 2);
    return [text, (near.side === "left") === (pieces[near.i].dir !== "rtl") ? 0 : text.length];
  }

  // Links lie over the words they are on, so a drag begun on one would drag the link. It highlights the words instead.
  container.addEventListener("dragstart", (e) => {
    if (!pressedAt || !e.target.closest?.(".annotationLayer a")) return;
    e.preventDefault();
    container.classList.add("past-links");
    const from = wordAt(...pressedAt);
    const extend = (ev) => {
      const to = from && wordAt(ev.clientX, ev.clientY);
      if (to) document.getSelection().setBaseAndExtent(...from, ...to);
    };
    const stop = () => {
      document.removeEventListener("pointermove", extend);
      setTimeout(() => container.classList.remove("past-links")); // after the click, which must not follow a link
    };
    document.addEventListener("pointermove", extend);
    for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, stop, { once: true });
  });
  // The place in the PDF's text at a point of the window, or null.
  function wordAt(x, y) {
    const at = document.caretPositionFromPoint?.(x, y);
    const range = at ? null : document.caretRangeFromPoint?.(x, y); // older Safari
    const [node, offset] = at ? [at.offsetNode, at.offset] : range ? [range.startContainer, range.startOffset] : [];
    return node?.nodeType === Node.TEXT_NODE && node.parentElement.closest(".textLayer") ? [node, offset] : null;
  }

  // Ctrl+wheel (and a trackpad pinch, which arrives as the same thing) zooms the
  // PDF about the pointer. Left to the browser it zooms the whole app, and
  // "fit width" then undoes that for the pages.
  let wheelBy = 1; // what is asked and not yet applied
  let wheelAt = null;
  let wheelFrame = 0;
  function onWheel(e) {
    if (!e.ctrlKey || !doc) return;
    e.preventDefault();
    const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1);
    wheelBy *= Math.min(ZOOM_STEP, Math.max(1 / ZOOM_STEP, Math.exp(-pixels * 0.01)));
    wheelAt = [e.clientX, e.clientY];
    wheelFrame ||= requestAnimationFrame(zoomByWheel);
  }
  function zoomByWheel() {
    wheelFrame = 0;
    const now = pdfViewer.currentScale;
    const wanted = Math.min(MAX_SCALE, Math.max(MIN_SCALE, now * wheelBy));
    const next = Math.round(wanted * 100) / 100; // PDF.js rounds to this
    if (Math.abs(next - now) < 0.005) {
      if (wanted === MIN_SCALE || wanted === MAX_SCALE) wheelBy = 1;
      return; // too small a movement so far: it adds to the next one
    }
    wheelBy = 1;
    const box = container.getBoundingClientRect();
    pdfViewer.updateScale({
      scaleFactor: next / now,
      drawingDelay: 300,
      // PDF.js measures from offsetLeft/Top, which are not window positions here.
      origin: [wheelAt[0] - box.left + container.offsetLeft, wheelAt[1] - box.top + container.offsetTop],
    });
  }
  container.parentElement.addEventListener("wheel", onWheel, { passive: false });

  // data: ArrayBuffer of the PDF file. Throws an Error with a plain-English message.
  // ready(): asked once it has loaded, just before it is shown. Resolves with false (another file has been
  // chosen since), which leaves everything as it is, or with the place to start at (null: the first page).
  // open() resolves with whether it was shown.
  async function open(data, ready = async () => null) {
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
    // A damaged file can load and yet have no first page to show.
    if (!(await newDoc.getPage(1).catch(() => null))) {
      newTask.destroy();
      throw new Error(DAMAGED);
    }
    const from = await ready();
    if (from === false) { newTask.destroy(); return false; }
    const oldTask = task;
    task = newTask;
    doc = newDoc;
    start = from;
    settled = false;
    pdfViewer.setDocument(doc);
    linkService.setDocument(doc, null);
    onPage?.(1, doc.numPages);
    if (oldTask) oldTask.destroy();
    return true;
  }

  function openErrorMessage(err) {
    const name = err?.name || "";
    if (name === "PasswordException" || /destroyed/i.test(err?.message || "")) {
      return "This PDF is locked with a password, so it can't be opened here yet.";
    }
    if (name === "InvalidPDFException") {
      return DAMAGED;
    }
    return "That PDF couldn't be opened. Try another file.";
  }

  // The text of one page (1-based) as lines: [{ text, h, y, x0, x1 }]. h is the
  // tallest letter height on the line (used to recognise headings). y is how
  // far down the page the line's baseline sits, as a fraction (0 top, 1
  // bottom); x0 and x1 where its words begin and end across the page (0 left,
  // 1 right), which tells the columns apart. All three are null on a rotated page.
  async function getPageLines(pageNumber) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const [left, bottom, right, top] = page.view;
    const upright = (page.rotate || 0) % 360 === 0 && top > bottom && right > left;
    const lines = [];
    let text = "";
    let h = 0;
    let y = null;
    let x0 = null;
    let x1 = null;
    for (const it of content.items) {
      text += it.str ?? "";
      if ((it.str || "").trim()) {
        if (it.height > h) h = it.height;
        if (upright && it.transform) {
          if (y === null) y = 1 - (it.transform[5] - bottom) / (top - bottom);
          const from = (it.transform[4] - left) / (right - left);
          const to = (it.transform[4] + (it.width || 0) - left) / (right - left);
          x0 = x0 === null ? from : Math.min(x0, from);
          x1 = x1 === null ? to : Math.max(x1, to);
        }
      }
      if (it.hasEOL) {
        lines.push({ text, h, y, x0, x1 });
        text = "";
        h = 0;
        y = x0 = x1 = null;
      }
    }
    if (text) lines.push({ text, h, y, x0, x1 });
    return lines;
  }

  // A picture of part of a page, drawn fresh from the PDF so it is sharp at
  // any zoom. region: { x, y, w, h } as fractions of the page.
  // Returns { dataUrl, mime, base64, width, height }.
  // maxBase64: the most it may take up in a request.
  async function captureRegion(pageNumber, region, maxSide = 1400, maxBase64 = Infinity) {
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
    const scale = regionScale(wide, tall, maxSide);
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
    // "print": drawn without animation frames, which a tab in the background does not get.
    await page.render({ canvasContext: ctx, viewport, intent: "print" }).promise;
    let dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    for (const quality of [0.75, 0.6, 0.45, 0.3]) {
      if (dataUrl.length <= maxBase64) break;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    const picture = {
      dataUrl,
      mime: "image/jpeg",
      base64: dataUrl.slice(dataUrl.indexOf(",") + 1),
      width: canvas.width,
      height: canvas.height,
    };
    canvas.width = canvas.height = 0; // a long box draws one for every page
    page.cleanup();
    return picture;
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
    await page.render({ canvasContext: ctx, viewport, intent: "print" }).promise;
    ctx.strokeStyle = "#e00000"; // drawn on the picture sent to the model, not on screen
    ctx.lineWidth = Math.max(3, Math.round(canvas.width / 250));
    ctx.strokeRect(region.x * canvas.width, region.y * canvas.height, region.w * canvas.width, region.h * canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    return { dataUrl, mime: "image/jpeg", base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: canvas.width, height: canvas.height };
  }

  // A whole page drawn small, for the thumbnails.
  // Returns { promise (the canvas, or null if cancelled first), cancel }.
  function drawPage(pageNumber, maxWidth, maxHeight) {
    let render = null;
    let cancelled = false;
    const promise = (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled) return null;
      const base = page.getViewport({ scale: 1 });
      const fit = Math.min(maxWidth / base.width, maxHeight / base.height);
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: fit * sharp });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      canvas.style.width = base.width * fit + "px";
      canvas.style.height = base.height * fit + "px";
      render = page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport, background: "#ffffff" });
      try {
        await render.promise;
      } catch (err) {
        canvas.width = canvas.height = 0;
        throw err;
      } finally {
        page.cleanup(); // a long PDF would otherwise keep every page's drawing data
      }
      return canvas;
    })();
    return { promise, cancel: () => { cancelled = true; render?.cancel(); } };
  }

  // The first few parts of a box across pages, for its note: two one under the
  // other, more side by side (a column of pages is too thin to see).
  async function captureStack(parts) {
    const shown = [];
    for (const part of parts.slice(0, STACKED)) {
      const image = new Image();
      image.src = (await captureRegion(part.page, part.region, 700)).dataUrl;
      await image.decode();
      shown.push(image);
    }
    const gap = 8;
    const row = shown.length > 2;
    const widths = shown.map((i) => i.naturalWidth);
    const heights = shown.map((i) => i.naturalHeight);
    const total = (sizes) => sizes.reduce((sum, n) => sum + n + gap, -gap);
    const canvas = document.createElement("canvas");
    canvas.width = row ? total(widths) : Math.max(...widths);
    canvas.height = row ? Math.max(...heights) : total(heights);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#999999"; // the gap between two pages, in the picture
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let at = 0;
    for (const image of shown) {
      ctx.drawImage(image, row ? at : 0, row ? 0 : at);
      at += (row ? image.naturalWidth : image.naturalHeight) + gap;
    }
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { dataUrl, mime: "image/jpeg", base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: canvas.width, height: canvas.height };
  }

  // The text inside a region of any page, drawn or not. An item counts by its centre.
  async function textIn(pageNumber, region) {
    const page = await doc.getPage(pageNumber);
    const view = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    let text = "";
    for (const item of items) {
      if (!item.transform) continue;
      const [a, b, c, d, e, f] = item.transform;
      const along = (item.width || 0) / 2 / (Math.hypot(a, b) || 1);
      const up = 0.35; // of the letter height, from the baseline to the middle
      const [x, y] = view.convertToViewportPoint(e + a * along + c * up, f + b * along + d * up);
      const fx = x / view.width;
      const fy = y / view.height;
      if (fx < region.x || fx > region.x + region.w || fy < region.y || fy > region.y + region.h) continue;
      text += item.str + (item.hasEOL ? " " : "");
    }
    return text.replace(/\s+/g, " ").trim();
  }

  // Nothing is drawn there. Faint pencil and grey scans count as something.
  async function isBlank(pageNumber, region) {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const scale = BLANK_CHECK_SIDE / Math.max(base.width * region.w, base.height * region.h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(base.width * region.w * scale));
    canvas.height = Math.max(1, Math.floor(base.height * region.h * scale));
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    const viewport = page.getViewport({ scale, offsetX: -region.x * base.width * scale, offsetY: -region.y * base.height * scale });
    await page.render({ canvasContext: ctx, viewport, background: "#ffffff" }).promise;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let inked = 0;
    for (let i = 0; i < data.length && inked < 4; i += 4) {
      if (Math.min(data[i], data[i + 1], data[i + 2]) < 235) inked++;
    }
    canvas.width = canvas.height = 0;
    return inked < 4;
  }

  // Everything drawn there is the PDF's own printed text. False when that cannot be told:
  // a page with an image may be a scan, and hidden text over it proves nothing about the ink.
  async function onlyPrint(pageNumber, region) {
    const page = await doc.getPage(pageNumber);
    const { fnArray, argsArray } = await page.getOperatorList();
    const hides = (fn, i) => fn === OPS.setTextRenderingMode && argsArray[i]?.[0] === 3;
    if (fnArray.some((fn, i) => PAINTS_IMAGE.has(fn) || hides(fn, i))) return false;
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, PRINT_CHECK_SIDE / Math.max(base.width * region.w, base.height * region.h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(base.width * region.w * scale));
    canvas.height = Math.max(1, Math.floor(base.height * region.h * scale));
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    const viewport = page.getViewport({ scale, offsetX: -region.x * base.width * scale, offsetY: -region.y * base.height * scale });
    await page.render({ canvasContext: ctx, viewport, intent: "print", background: "#ffffff" }).promise;
    const boxes = [];
    for (const item of (await page.getTextContent()).items) {
      if (!item.transform || !item.str.trim()) continue;
      const [a, b, c, d, e, f] = item.transform;
      const wide = Math.hypot(a, b) || 1;
      const tall = Math.hypot(c, d) || 1;
      // One letter's height to spare on every side.
      const corners = [-tall / wide, ((item.width || 0) + tall) / wide].flatMap((along) =>
        [-1.3, 1.9].map((up) => viewport.convertToViewportPoint(e + a * along + c * up, f + b * along + d * up)));
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      boxes.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
    }
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const plain = onlyText(data, canvas.width, canvas.height, boxes);
    canvas.width = canvas.height = 0;
    return plain;
  }

  function zoomBy(factor) {
    if (!doc) return;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pdfViewer.currentScale * factor));
    pdfViewer.currentScaleValue = String(Math.round(next * 100) / 100);
  }

  // parts: the rest of a box across pages, flashed with it.
  // Scroll to a passage and flash it. anchor: { page, marks: [{x, y, w, h}] }
  // with positions as fractions of the page, so it works at any zoom.
  function showPassage(anchor, parts = []) {
    const pageEl = container.querySelector(`.page[data-page-number="${anchor.page}"]`);
    if (!pageEl || !anchor.marks.length) return;
    const pageBox = pageInnerBox(pageEl);
    const view = container.getBoundingClientRect();
    const top = Math.min(...anchor.marks.map((m) => m.y));
    // Sideways only if some of it is out of sight, as when zoomed in on another column.
    const from = pageBox.left - view.left + Math.min(...anchor.marks.map((m) => m.x)) * pageBox.width;
    const to = pageBox.left - view.left + Math.max(...anchor.marks.map((m) => m.x + m.w)) * pageBox.width;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({
      ...((from < 0 || to > container.clientWidth) && { left: container.scrollLeft + from - PASSAGE_EDGE }),
      top: container.scrollTop + (pageBox.top - view.top) + top * pageBox.height - container.clientHeight / 3,
      behavior: still ? "auto" : "smooth",
    });
    for (const old of container.querySelectorAll(".passage-flash")) old.remove();
    const flashes = anchor.marks.map((m) => [pageEl, m]);
    for (const part of parts) {
      const el = container.querySelector(`.page[data-page-number="${part.page}"]`);
      if (el && part.page !== anchor.page) flashes.push([el, part.region]);
    }
    for (const [el, m] of flashes) {
      const mark = document.createElement("div");
      mark.className = "passage-flash";
      mark.style.cssText =
        `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%`;
      el.append(mark);
      setTimeout(() => mark.remove(), 2200);
    }
  }

  return {
    open,
    getPageLines,
    captureRegion,
    capturePage,
    captureStack,
    textIn,
    onlyPrint,
    isBlank,
    drawPage,
    goToPage: (n) => { if (doc) pdfViewer.currentPageNumber = n; },
    focus: () => container.focus({ preventScroll: true }),
    pageCount: () => (doc ? doc.numPages : 0),
    currentPage: () => (doc ? pdfViewer.currentPageNumber : 0),
    showPassage,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    fitWidth: () => { if (doc) pdfViewer.currentScaleValue = "page-width"; },
    hasDocument: () => !!doc,
  };
}
