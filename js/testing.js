// Development settings, set in the "Testing" section of Settings and
// remembered in this browser. The old address switches (?timing=1, ?try=,
// ?image=off, ?context=off|page, ?budget=N) still work and win over the
// saved settings; they exist for the automated tests.
const params = new URLSearchParams(location.search);
const NAMES = {
  timing: "margin.test.timing",
  model: "margin.test.model",
  picture: "margin.test.picture",
  earlier: "margin.test.earlier",
};
const saved = (name) => {
  try { return localStorage.getItem(NAMES[name]); } catch { return null; }
};

export const testing = {
  // What Settings shows (the saved values, without address overrides).
  saved: {
    timing: () => saved("timing") === "1",
    model: () => saved("model") || "",
    picture: () => saved("picture") !== "0",
    earlier: () => saved("earlier") !== "0",
  },
  save(name, value) {
    try {
      if (value === "" || value === null) localStorage.removeItem(NAMES[name]);
      else localStorage.setItem(NAMES[name], typeof value === "boolean" ? (value ? "1" : "0") : value);
    } catch { /* not kept */ }
  },
  // What the app acts on.
  showTiming: () => params.get("timing") === "1" || saved("timing") === "1",
  model: () => params.get("try") ?? (saved("model") || ""),
  sendPicture: () => (params.get("image") === "off" ? false : saved("picture") !== "0"),
  contextScope: () =>
    ({ off: "off", page: "page" })[params.get("context")] || (saved("earlier") === "0" ? "off" : "auto"),
  budget: () => Number(params.get("budget")) || undefined,
};
