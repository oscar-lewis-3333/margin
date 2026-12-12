// Builds what is sent to the model for one highlight.

// The first two sentences are the product's instruction, word for word.
// The rest only fixes the output format so the reply can be displayed.
const INSTRUCTION =
  "Explain the intuition behind the highlighted passage in 2-4 sentences for a " +
  "reader of this document. Write maths in LaTeX. " +
  "Put inline maths between single dollar signs and displayed maths between " +
  "double dollar signs. Otherwise reply in plain text with no Markdown.";

// pageText may be empty (the hidden ?context=off test switch).
export function buildRequest({ highlight, pageText }) {
  const page = pageText.trim()
    ? "Text of the page the passage is on (extracted from a PDF, so symbols and " +
      "formulas may be garbled):\n" +
      "<page>\n" + pageText.trim() + "\n</page>\n\n"
    : "";
  const user = page + "Highlighted passage:\n<highlight>\n" + highlight.trim() + "\n</highlight>";
  return { system: INSTRUCTION, user };
}
