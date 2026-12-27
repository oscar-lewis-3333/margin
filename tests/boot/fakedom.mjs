// A permissive stand-in for the page, just enough for js/app.js to run its start-up code in Node.
// Every element answers every question with something harmless: a method that returns another
// element, an empty string, zero, an empty list. It does not draw or lay out anything; it exists so
// that the code which runs when the page loads (wiring, creating the modules, registering
// handlers) runs for real, and fails loudly if it is wrong.
const noop = () => {};
const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null };
};
const EMPTY_STRING = new Set(["value", "textContent", "innerHTML", "className", "id", "title", "href", "src", "placeholder", "type", "name", "innerText", "nodeName", "tagName", "dir", "lang"]);
const ZERO = new Set(["clientWidth", "clientHeight", "offsetWidth", "offsetHeight", "offsetLeft", "offsetTop", "scrollTop", "scrollLeft", "scrollHeight", "scrollWidth", "length", "selectionStart", "selectionEnd", "tabIndex"]);
const FALSE = new Set(["hidden", "checked", "disabled", "open", "isContentEditable", "defaultPrevented", "isComposing"]);
const LISTS = new Set(["files", "options", "children", "childNodes", "attributes", "elements", "classList_"]);

export function element(tag = "div") {
  const written = new Map();
  const dataset = {};
  const self = new Proxy(function () {}, {
    get(_, p) {
      if (p === Symbol.toPrimitive) return () => "";
      if (p === Symbol.iterator) return function* () {};
      if (p === "then") return undefined; // so that awaiting one does not wait for ever
      if (written.has(p)) return written.get(p);
      if (p === "dataset") return dataset;
      if (p === "style") { const s = { setProperty: noop, removeProperty: noop, cssText: "" }; written.set(p, s); return s; }
      if (p === "classList") return { add: noop, remove: noop, toggle: noop, contains: () => false, replace: noop };
      if (p === "isConnected") return true;
      if (p === "nodeType") return 1;
      if (LISTS.has(p)) return [];
      if (EMPTY_STRING.has(p)) return "";
      if (ZERO.has(p)) return 0;
      if (FALSE.has(p)) return false;
      switch (p) {
        case "getBoundingClientRect": return () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 });
        case "getClientRects": return () => [];
        case "querySelector": case "namedItem": return () => element();
        case "closest": case "getAttribute": return () => null;
        case "querySelectorAll": case "getElementsByTagName": return () => [];
        case "contains": case "matches": case "hasAttribute": case "checkValidity": case "showModal_": return () => false;
        case "ownerDocument": return globalThis.document;
        case "parentElement": case "parentNode": case "firstChild": case "lastChild": case "nextSibling": case "previousSibling": case "firstElementChild": return null;
        case "childElementCount": return 0;
      }
      return typeof p === "string" ? (...args) => element() : undefined;
    },
    set(_, p, v) { written.set(p, v); return true; },
    // Object.defineProperties(element, { value: { get, set } }): kept as plain values, which is enough here.
    defineProperty(_, p, desc) { written.set(p, "get" in desc ? desc.get() : desc.value); return true; },
    has: () => true,
    apply: () => element(),
    construct: () => element(),
  });
  return self;
}

export function installPage({ search = "?mock=1" } = {}) {
  const byId = new Map();
  const documentElement = element("html");
  const selection = { isCollapsed: true, rangeCount: 0, removeAllRanges: noop, toString: () => "", getRangeAt: () => ({}), anchorNode: null };
  const doc = {
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, element()); return byId.get(id); },
    createElement: (tag) => element(tag),
    createElementNS: (ns, tag) => element(tag),
    createTextNode: () => element(),
    createComment: () => element(),
    createRange: () => element(),
    createDocumentFragment: () => element(),
    querySelector: () => element(),
    querySelectorAll: () => [],
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    getSelection: () => selection,
    documentElement,
    body: element("body"),
    head: element("head"),
    title: "",
    hidden: false,
    readyState: "complete",
    compatMode: "CSS1Compat",
    activeElement: null,
    fonts: { ready: Promise.resolve(), load: async () => [] },
  };
  const win = {
    APP_NAME: "Margin",
    MARGIN_VERSION: "test",
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop }),
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    getSelection: () => selection,
  };
  const loc = { search, pathname: "/", origin: "http://localhost:8765", href: "http://localhost:8765/" + search, hostname: "localhost", protocol: "http:", hash: "", assign: noop, replace: noop };
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("document", doc);
  define("window", win);
  define("location", loc);
  define("navigator", { platform: "Linux", userAgent: "node", clipboard: { writeText: async () => {} }, storage: { persist: async () => true }, language: "en-GB" });
  define("history", { replaceState: noop, pushState: noop });
  define("localStorage", store());
  define("sessionStorage", store());
  define("Node", { ELEMENT_NODE: 1, TEXT_NODE: 3 });
  define("Range", class {});
  define("Option", function Option(text, value) { return element("option"); });
  define("Image", function Image() { return element("img"); });
  define("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  define("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  define("requestAnimationFrame", (f) => setTimeout(() => f(performance.now()), 0));
  define("cancelAnimationFrame", (id) => clearTimeout(id));
  define("Event", class { constructor(type) { this.type = type; } });
  // No indexedDB: store.js then reports "no storage", the same path as private browsing.
  return { document: doc, window: win, documentElement };
}
