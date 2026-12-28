// Small pure helpers for showing and saving the replies of the model.
import { hintProgress } from "./hintstate.js";
import { earned } from "./notes.js";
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
const CUT_OFF_TALKED = "Answer cut off before it finished. For a complete one, clear the chat and then try again";
export const CHAT_CUT_OFF = "[Reply cut off before it finished.]";
export const keepPartial = (signal) => (err) => {
  if (err?.partial?.trim() && !signal.aborted) return { text: err.partial, cutOff: true };
  throw err;
};

// The line under an answer: which model gave a deeper one, and whether it was cut off.
// A summary's length, its type if it has one, and why the length is not the one asked for.
export const summaryNote = (k) => !k.summaryLength ? "" : [
  `Length: ${summaryLengthLabel(k.summaryLength)}`,
  k.summaryType === "other" && k.summaryOwn ? `Type: Own: “${k.summaryOwn.length > 60 ? k.summaryOwn.slice(0, 60).trimEnd() + "…" : k.summaryOwn}”`
    : k.summaryType && k.summaryType !== "paragraph" && `Type: ${summaryTypeLabel(k.summaryType)}`,
  k.summaryRaised && `${summaryTypeLabel(k.summaryType)} needs at least ${summaryLengthLabel(SUMMARY_TYPES.find((t) => t.id === k.summaryType)?.min).toLowerCase()}, so it is written at that length`,
].filter(Boolean).join(". ");
// A reply with LaTeX commands in it and no dollar signs (or \( \[) at all: nothing in it is typeset. Only
// commands that are plainly maths count, and a fenced block (code, LaTeX source) is never judged.
const LATEX_COMMANDS = new Set((
  "frac sqrt sum prod int oint lim log ln sin cos tan mathbf mathbb mathcal mathrm overline underline hat bar vec top left right " +
  "cdot times div pm leq geq le ge neq approx equiv sim propto infty partial nabla binom text quad " +
  "alpha beta gamma delta epsilon varepsilon zeta eta theta lambda mu nu xi pi rho sigma tau phi varphi chi psi omega " +
  "Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega in notin subset subseteq supset supseteq cup cap setminus emptyset " +
  "forall exists neg land lor implies iff to mapsto ldots cdots"
).split(" "));
export function hasBareMaths(text) {
  const t = String(text ?? "").replace(/\\\$/g, ""); // \$ is money, not a maths delimiter
  if (/\$|\\\(|\\\[|```/.test(t)) return false;
  return (t.match(/\\([A-Za-z]+)/g) || []).filter((c) => LATEX_COMMANDS.has(c.slice(1))).length >= 2;
}
export const BARE_MATHS = "Some maths came without dollar signs, so it is shown as written. Try again may fix it";
const BARE_MATHS_TALKED = "Some maths came without dollar signs, so it is shown as written. Clearing the chat and then trying again may fix it";
// A drawn box whose picture did not go with it: which of the two reasons.
const WORDS_ONLY = {
  model: "This model cannot read pictures, so it had only the words in the box. For a figure, choose another model in Settings",
  picture: "The picture of the box could not be taken, so the model had only the words in it",
};
// Try again is not offered under a chat (see kindActions in app.js), so it is not named there as it stands.
export const statusOf = (k) => {
  const talked = (k.chat || []).some((x) => !earned(x));
  return [
    k.deepNote,
    k.cutOff ? (talked ? CUT_OFF_TALKED : CUT_OFF) : "",
    WORDS_ONLY[k.wordsOnly] || "",
    hasBareMaths(k.answer) ? (talked ? BARE_MATHS_TALKED : BARE_MATHS) : "",
    summaryNote(k), hintProgress(k),
  ].filter(Boolean).join(". ");
};
