// Stands in for js/viewer.js, which needs PDF.js (a library, and a canvas). Every method answers harmlessly.
export const pageInnerBox = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
export const createViewer = () => new Proxy({}, {
  get: (_, name) => (name === "hasDocument" ? () => false : name === "pageCount" ? () => 0 : async () => undefined),
});
