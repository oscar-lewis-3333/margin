// Builds what is sent to the model for one explanation.

export const MODES = [
  { id: "intuition", label: "Intuition" },
  { id: "define", label: "Define the terms" },
  { id: "why", label: "Why is this step true" },
];
export const DEFAULT_READER = "a university student who has taken first courses in calculus and linear algebra";

const OPENING =
  "You are a patient tutor sitting beside someone who is reading a technical " +
  'text. They have stopped at the lines given below under "Lines". ';

// Shared by every mode: teach the subject, never talk about the writing.
const VOICE =
  '- Begin with the idea itself. Never mention "the passage", "the highlighted ' +
  'text", "the text", "the author", "this section" or that anything was ' +
  "selected. Talk about the subject, not about the writing.\n";
const NOTATION =
  "- Use only notation and concepts already introduced in the document, or " +
  "more elementary ones. Define any other term in a few words.\n" +
  "- Two to four sentences. No preamble, no closing summary.\n" +
  "- When the lines state a specific formula or result, explain that " +
  "specific formula or result, not only the general rule behind it.\n" +
  "- Address every idea the lines contain. If they announce or combine " +
  "several topics, give the crux of each in turn.\n" +
  "- Write one paragraph, with no line breaks.\n";

// The Intuition text is the owner's wording, word for word. The other two
// modes keep its shape: crux first, build outward, same voice.
const TASKS = {
  intuition:
    OPENING + "Teach them the idea in those lines.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the single idea everything else " +
    "depends on, said plainly.\n" +
    "- Then build from the crux: why it holds or what it achieves, using a " +
    "concrete picture, the simplest case, or an everyday comparison. Each " +
    "sentence should follow from the one before.\n" +
    NOTATION +
    '\nPoor opening: "The highlighted passage explains that convolution ' +
    'produces a continuous function."\n' +
    'Good opening: "Averaging a rough function over a small sliding window ' +
    'irons out its jumps."',
  define:
    OPENING + "Teach them what the terms and symbols in those lines mean.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the one term or symbol the lines " +
    "hinge on, and what it means, said plainly.\n" +
    "- Then build from the crux: what each other unfamiliar term or symbol " +
    "means, in the order needed to read the lines, each in a few plain words " +
    "with the job it does here.\n" +
    NOTATION +
    '\nPoor opening: "The passage uses the term compact support."\n' +
    'Good opening: "A function has compact support when it is zero everywhere ' +
    'outside some bounded region."',
  why:
    OPENING + "Teach them why the step in those lines is true.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the single fact or move that makes " +
    "the step work, said plainly.\n" +
    "- Then build from the crux: how the step follows from it. When it rests " +
    "on an earlier definition or numbered result, say what that result " +
    "states, not just its number. Each sentence should follow from the one " +
    "before.\n" +
    NOTATION +
    '\nPoor opening: "This step is true because the author applies Lemma 2."\n' +
    'Good opening: "The limit can move inside the integral because every term ' +
    'stays below one fixed function whose integral is finite."',
};

// Only fixes the output format so the reply can be displayed.
const FORMAT =
  "Write maths in LaTeX. Put inline maths between single dollar signs and " +
  "displayed maths between double dollar signs. Otherwise reply in plain text " +
  "with no Markdown.";

// lines: the text being explained ("" when only an image is available).
// pieces: document text before the lines, cut at page breaks.
// cited: [{ label, page, text }].
// Returns { system, user, parts, stable }. parts joined together are exactly
// `user`; the first `stable` of them are whole earlier pages, which stay the
// same from one highlight to the next, so they come first and a provider
// that caches can reuse them.
export function buildRequest({ mode, reader, lines, pieces = [], cited, hasImage }) {
  const system =
    (TASKS[mode] || TASKS.intuition) +
    `\n\nThe reader is ${(reader || DEFAULT_READER).trim()}. Pitch the explanation at that level.` +
    "\n\n" + FORMAT;

  const parts = [];
  let user = "";
  if (pieces.join("")) {
    const head =
      "Earlier in the document (text extracted from a PDF, so symbols and " +
      "formulas may be garbled):\n<earlier>\n";
    pieces.slice(0, -1).forEach((piece, i) => parts.push((i === 0 ? head : "") + piece));
    user += (pieces.length === 1 ? head : "") + pieces[pieces.length - 1] + "\n</earlier>\n\n";
  }
  if (cited?.length) {
    user +=
      "Numbered results that the lines refer to, as stated in the document:\n<results>\n" +
      cited.map((c) => `${c.label} (page ${c.page}): ${c.text}`).join("\n\n") +
      "\n</results>\n\n";
  }
  const text = lines.trim();
  if (text && hasImage) {
    user +=
      "Lines (the attached image shows the same lines as printed; trust the " +
      "image for symbols and formulas):\n<lines>\n" + text + "\n</lines>";
  } else if (text) {
    user += "Lines:\n<lines>\n" + text + "\n</lines>";
  } else {
    user += "Lines: shown in the attached image.";
  }
  const stable = parts.length;
  parts.push(user);
  return { system, user: parts.join(""), parts, stable };
}
