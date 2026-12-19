// Small pure helpers for showing and saving the replies of the model.
import { hintProgress } from "./hintstate.js";
import { summaryLengthLabel, summaryTypeLabel, SUMMARY_TYPES } from "./prompt.js";

export const shortDate = (ms) => {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};

export const seconds = (ms) => (ms / 1000).toFixed(1) + " s";

// The pictures sent, in words, for "What was sent".
export const picturesSent = ({ image, pageImage, images }) =>
  images.length
    ? `${images.length} JPEGs, pages ${images.map((picture) => picture.page).join(", ")}`
    : image ? `${image.width}×${image.height} JPEG` + (pageImage ? `, and the whole page ${pageImage.width}×${pageImage.height}` : "") : "";

// A reply that broke off part-way (connection lost, an error mid-reply, or its
// length limit) is shown as far as it got, marked as cut off, rather than lost.
// It is never kept in saved answers, so asking again really asks again.
export const CUT_OFF = "Answer cut off before it finished. Try again for a complete one";
export const CHAT_CUT_OFF = "[Reply cut off before it finished.]";
export const keepPartial = (signal) => (err) => {
  if (err?.partial?.trim() && !signal.aborted) return { text: err.partial, cutOff: true };
  throw err;
};

// The line under an answer: which model gave a deeper one, and whether it was cut off.
// A summary's length, its type if it has one, and why the length is not the one asked for.
export const summaryNote = (k) => !k.summaryLength ? "" : [
  `Length: ${summaryLengthLabel(k.summaryLength)}`,
  k.summaryType && k.summaryType !== "paragraph" && `Type: ${summaryTypeLabel(k.summaryType)}`,
  k.summaryRaised && `${summaryTypeLabel(k.summaryType)} needs at least ${summaryLengthLabel(SUMMARY_TYPES.find((t) => t.id === k.summaryType)?.min).toLowerCase()}, so it is written at that length`,
].filter(Boolean).join(". ");
export const statusOf = (k) => [k.deepNote, k.cutOff ? CUT_OFF : "", summaryNote(k), hintProgress(k)].filter(Boolean).join(". ");
