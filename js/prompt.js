// Builds what is sent to the model for one explanation.

export const MODES = [
  { id: "intuition", label: "Intuition" },
  { id: "define", label: "Define the terms" },
  { id: "why", label: "Why is this step true" },
  { id: "python", label: "Test it in Python" },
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
  // Not prose, so it has its own length and format rules instead of NOTATION.
  python:
    OPENING + "Teach them to check the claim in those lines with a short " +
    "Python program they can run and watch it hold.\n\n" +
    VOICE +
    "- First sentence: the claim being checked, said plainly, and how the " +
    "program checks it (for example: tries many random values and compares " +
    "both sides).\n" +
    "- Then one Python program in a single fenced block that starts with " +
    "```python and ends with ```. Test the specific formula or result in the " +
    "lines with concrete numbers, not a general rule. Use only the standard " +
    "library and NumPy. At most 25 lines, a few short comments, no functions " +
    "that are not needed. Compare floating-point results with a tolerance. " +
    "Print what was compared and whether it held.\n" +
    "- Choose the check that fits: random trials for an identity or " +
    "inequality, growing partial sums or shrinking step sizes for a limit or " +
    "series, a small worked example for a construction or algorithm, a search " +
    "for a counterexample when the claim says one cannot exist.\n" +
    "- After the block, one sentence on what the output shows, and that " +
    "passing trials support the claim but do not prove it.\n" +
    "- If nothing in the lines can be checked by computing (prose with no " +
    "claim, or a bare definition), say so in one sentence and check the " +
    "nearest thing that can be, such as a concrete example of the definition. " +
    "If even that makes no sense, give no code.\n" +
    "- Use only notation and concepts already introduced in the document, or " +
    "more elementary ones.\n" +
    '\nPoor opening: "This code tests the highlighted inequality."\n' +
    'Good opening: "The triangle inequality says $|a+b| \\le |a|+|b|$; the ' +
    'program tries thousands of random pairs and looks for one that breaks it."',
};

// Only fixes the output format so the reply can be displayed.
const FORMAT =
  "Write maths in LaTeX. Put inline maths between single dollar signs and " +
  "displayed maths between double dollar signs. Otherwise reply in plain text " +
  "with no Markdown.";
const CODE_FORMAT =
  "Outside the code block, write maths in LaTeX: inline maths between single " +
  "dollar signs, displayed maths between double dollar signs. Never put LaTeX " +
  "inside the code. Apart from the one fenced code block, reply in plain text " +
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
    "\n\n" + (mode === "python" ? CODE_FORMAT : FORMAT);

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
