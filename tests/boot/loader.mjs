// The test loader (../loader.mjs), plus: js/viewer.js is replaced by viewer-stub.js.
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
export { resolve } from "../loader.mjs";
import { load as baseLoad } from "../loader.mjs";

const VIEWER = fileURLToPath(new URL("../../js/viewer.js", import.meta.url));
const STUB = fileURLToPath(new URL("./viewer-stub.js", import.meta.url));

export async function load(url, context, next) {
  if (url.startsWith("file:") && fileURLToPath(url) === VIEWER) return { format: "module", source: await readFile(STUB, "utf8"), shortCircuit: true };
  return baseLoad(url, context, next);
}
