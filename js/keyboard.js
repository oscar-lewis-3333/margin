// The maths keypad's tabs (composer.js), named for what they hold. A key is a piece of LaTeX; #? is
// an empty place to fill in, and #0 the selected text (or an empty place). Plain data: edit the keys
// and the tab names here.
const row = (...keys) => keys;

export const KEYPAD_TABS = [
  {
    label: "123",
    tip: "Numbers and the usual signs",
    rows: [
      row("7", "8", "9", "\\div", "(", ")", "\\frac{#0}{#?}"),
      row("4", "5", "6", "\\times", "[", "]", "x^{#?}"),
      row("1", "2", "3", "-", "=", "<", "x_{#?}"),
      row("0", ".", ",", "+", "\\neq", ">", "\\sqrt{#0}"),
      row("x", "y", "n", "\\leq", "\\geq", "\\pm", "\\left\\vert#0\\right\\vert"),
    ],
  },
  {
    label: "f(x)",
    tip: "Functions: trig, logs, powers, calculus",
    rows: [
      row("\\sin", "\\cos", "\\tan", "\\arcsin", "\\arccos", "\\arctan", "\\sinh", "\\cosh", "\\tanh"),
      row("\\ln", "\\log", "\\log_{#?}", "e^{#?}", "10^{#?}", "\\exp", "\\sqrt[#?]{#0}", "\\infty", "\\pi"),
      row("\\frac{d}{dx}", "\\frac{\\partial}{\\partial x}", "f'", "\\lim_{#?\\to #?}", "\\int", "\\int_{#?}^{#?}", "\\oint", "\\sum_{#?}^{#?}", "\\prod_{#?}^{#?}"),
      row("\\binom{#?}{#?}", "\\left(#0\\right)", "\\left[#0\\right]", "\\left\\{#0\\right\\}", "\\cdot", "\\circ", "\\nabla", "\\Delta", "\\vec{#0}"),
    ],
  },
  {
    label: "Sets & logic",
    tip: "Sets and logic, for proofs",
    rows: [
      row("\\in", "\\notin", "\\subset", "\\subseteq", "\\supset", "\\cup", "\\cap", "\\setminus", "\\emptyset"),
      row("\\forall", "\\exists", "\\nexists", "\\neg", "\\land", "\\lor", "\\Rightarrow", "\\Leftrightarrow", "\\to"),
      row("\\mathbb{R}", "\\mathbb{N}", "\\mathbb{Z}", "\\mathbb{Q}", "\\mathbb{C}", "\\mid", "\\equiv", "\\sim", "\\approx"),
      row("\\therefore", "\\because", "\\blacksquare", "\\ldots", "\\cdots", "\\overline{#0}", "\\hat{#0}", "\\bar{#0}", "\\propto"),
    ],
  },
  {
    label: "αβγ",
    tip: "Greek letters",
    rows: [
      row("\\alpha", "\\beta", "\\gamma", "\\delta", "\\epsilon", "\\varepsilon", "\\zeta", "\\eta", "\\theta"),
      row("\\iota", "\\kappa", "\\lambda", "\\mu", "\\nu", "\\xi", "\\pi", "\\rho", "\\sigma"),
      row("\\tau", "\\upsilon", "\\phi", "\\varphi", "\\chi", "\\psi", "\\omega", "\\Gamma", "\\Delta"),
      row("\\Theta", "\\Lambda", "\\Xi", "\\Pi", "\\Sigma", "\\Phi", "\\Psi", "\\Omega", "\\partial"),
    ],
  },
];
