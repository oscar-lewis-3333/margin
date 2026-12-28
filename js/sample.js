// The sample PDF that comes with Margin, and the explanations recorded for it (sampleanswers.js), which are shown to a
// reader who has no key. Which of them a highlight gets goes by where it is on the page. Nothing here touches the page.
import { dropBoxMark, splitTitle } from "./prompt.js";

export const SAMPLE = {
  url: "sample/why-averaging-smooths.pdf",
  name: "Why averaging smooths (sample).pdf",
  digest: "3e6ea4c6ec7e3b1e3a6203285c2a988f3ffbe9a5a05d7a233060537bbd2f17a8", // of its first printing: what its notes are kept under
  bytes: "003c46ddc067be8788b7992a9a3ae8d1d8879bbae9b29e0fc197eb97afe1e88f", // of the file as it is now, with the same words in the same places
};
// What a PDF's notes are kept under, from the digest of its bytes: that digest, so it is recognised however it is opened.
export const documentId = (digest) => (digest === SAMPLE.bytes ? SAMPLE.digest : digest);
export const isSample = (docId) => docId === SAMPLE.digest;

// Fetched once, when the sample is opened. Null if it could not be: then it is tried again the next time.
let loading = null;
export const loadRecordings = () => (loading ||= import("./sampleanswers.js").catch(() => { loading = null; return null; }));

const area = (rects) => rects.reduce((sum, [, , w, h]) => sum + w * h, 0);
// How much of a rectangle is covered. By points, as a browser may list the same words more than once.
const ACROSS = 60, DOWN = 16;
function covered(rects, [x, y, w, h]) {
  let hits = 0;
  for (let i = 0; i < ACROSS; i++) for (let j = 0; j < DOWN; j++) {
    const px = x + ((i + 0.5) / ACROSS) * w;
    const py = y + ((j + 0.5) / DOWN) * h;
    if (rects.some(([a, b, c, d]) => px >= a && px <= a + c && py >= b && py <= b + d)) hits++;
  }
  return (hits / (ACROSS * DOWN)) * w * h;
}

// place: the one that has more than half of what the highlight or box covers. Null when none has.
// under: every place it covers some of, in reading order.
const GRAZED = 0.2; // less than this, of the highlight and of the place, is a slip of the hand
export function placesFor(selection, places) {
  const list = ({ x, y, w, h }) => [x, y, w, h];
  const pages = selection.parts?.length > 1
    ? selection.parts.map((p) => [p.page, [list(p.region)]])
    : [[selection.firstPage, (selection.box ? [selection.region] : selection.anchor.marks).map(list)]];
  const under = [];
  for (const place of places) {
    const rects = pages.filter(([page]) => page === place.page).flatMap(([, r]) => r);
    if (!rects.length) continue;
    const share = place.at.reduce((sum, at) => sum + covered(rects, at), 0);
    if (share > GRAZED * Math.min(area(rects), area(place.at))) under.push({ place, share });
  }
  const all = under.reduce((sum, u) => sum + u.share, 0);
  return { place: under.find((u) => u.share > all / 2)?.place || null, under: under.map((u) => u.place) };
}

// A recorded reply as it is shown: read as any reply is (ask(), in app.js).
export function recordingOf(place, mode) {
  const text = place?.answers[mode];
  return text ? splitTitle(dropBoxMark(text), true) : null;
}

// The place's own lines, as a highlight of them would be; for the figure, as a box round it.
export function selectionOf(place) {
  const marks = place.at.map(([x, y, w, h]) => ({ x, y, w, h }));
  const x = Math.min(...marks.map((m) => m.x));
  const y = Math.min(...marks.map((m) => m.y));
  const region = { x, y, w: Math.max(...marks.map((m) => m.x + m.w)) - x, h: Math.max(...marks.map((m) => m.y + m.h)) - y };
  return { text: place.lines, firstPage: place.page, lastPage: place.page, anchor: { page: place.page, marks }, region, box: !!place.boxed };
}

// What is kept with a recorded answer, and marks it as one. about: the lines it explains, unless they are the ones highlighted.
const ABOUT_CHARS = 60;
export function recordedAs(place, selection, { BY, ON }) {
  return { by: BY, on: ON, place: place.id, ...(!sameLines(selection.text, place.lines) && { about: aboutOf(place) }) };
}
const bare = (text) => (text || "").replace(/[^\p{L}\p{N}]/gu, "");
function sameLines(a, b) {
  const [short, long] = [bare(a), bare(b)].sort((x, y) => x.length - y.length);
  return long.includes(short) && short.length >= 0.9 * long.length;
}
function aboutOf({ lines, boxed }) {
  if (boxed) return lines.match(/Figure \d+/)?.[0] || "the figure";
  return lines.length <= ABOUT_CHARS ? `“${lines}”` : `“${lines.slice(0, ABOUT_CHARS + 1).replace(/\s+\S*$/, "")}…”`;
}

// The label under a recorded answer. settings: the reader has changed how explanations are written.
export function recordedNote({ by, on, about }, { settings = false } = {}) {
  const day = new Date(on).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return [
    `Recorded from ${by} on ${day}, not a live answer.`,
    about && `It explains ${about}.`,
    settings && "Your language, level and style settings apply to live answers.",
  ].filter(Boolean).join(" ");
}
