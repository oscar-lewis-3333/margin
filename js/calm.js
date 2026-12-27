// What is on screen when, so that a control shows only when it does something.

// The pickers at the top of the panel. chooseKind, chooseSummary: Settings asks for the kind, or for
// a summary's type and length, after each highlight. kind: the one in "Explain as".
export function panelTools({ chooseKind, chooseSummary, kind }) {
  return {
    kind: !chooseKind,
    summary: !chooseKind && !chooseSummary && kind === "summary",
    code: !chooseKind && kind === "python",
  };
}

// Choosing a kind after a highlight: the ones that explain come first, the rest wait under "More…".
const FIRST_KINDS = new Set(["intuition", "define", "why"]);
export const splitKinds = (kinds) => ({
  first: kinds.filter((k) => FIRST_KINDS.has(k.id)),
  more: kinds.filter((k) => !FIRST_KINDS.has(k.id)),
});

// The buttons under an answer: the ones seldom needed go in a "More…" menu at the end.
// keepRetry: the answer's own message says to press Try again, so it must be in sight.
export function tuckAway(items, { keepRetry = false } = {}) {
  const tucked = items.filter((i) => i.label === "Delete explanation" || (i.label === "Try again" && !keepRetry));
  if (!tucked.length) return items;
  return [...items.filter((i) => !tucked.includes(i)), {
    label: "More…",
    choices: tucked.map(({ label }) => ({ id: label, label })),
    onChoose: (id, menu) => tucked.find((i) => i.label === id).run(menu),
  }];
}
