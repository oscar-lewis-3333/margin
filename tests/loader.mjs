// Test-only: lets Node read the app's js/ files as ES modules without a package.json
// (the app has none, and adding one would be a package manager by another name),
// and resolves the bare name "katex" the way the page's import map does.
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const JS = fileURLToPath(new URL("js/", ROOT));
// The library folder is named once, in index.html; read it from there so this never goes stale.
const KATEX_DIR = readFileSync(new URL("index.html", ROOT), "utf8").match(/KATEX_DIR = "([^"]+)"/)[1];

export async function resolve(specifier, context, next) {
  if (specifier === "katex") return { url: pathToFileURL(fileURLToPath(new URL(`${KATEX_DIR}/dist/katex.mjs`, ROOT))).href, shortCircuit: true };
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.startsWith("file:") && fileURLToPath(url).startsWith(JS) && url.endsWith(".js")) {
    return next(url, { ...context, format: "module" });
  }
  return next(url, context);
}
