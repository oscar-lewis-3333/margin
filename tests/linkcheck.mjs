// Parses and links every module under js/ without running any of it, the way the browser
// will: a syntax error, a missing file, or an import of a name the other file does not
// export (a typo, a rename) is reported here instead of when someone opens the page.
// Run by links.test.mjs, which gives Node the flag this needs (--experimental-vm-modules).
import vm from "node:vm";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BARE = new Map(); // bare names the page's import map provides, as empty modules
const known = new Set(["pdfjs", "pdfjs-viewer", "pdfjs-worker", "katex"]);

const modules = new Map(); // file path -> vm module
function files(dir) {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".js") ? [join(dir, n)] : []));
}
function moduleFor(path) {
  if (!modules.has(path)) {
    modules.set(path, new vm.SourceTextModule(readFileSync(path, "utf8"), {
      identifier: pathToFileURL(path).href,
      importModuleDynamically: () => { throw new Error("not run"); },
    }));
  }
  return modules.get(path);
}
async function linker(specifier, referencing) {
  if (known.has(specifier)) {
    if (!BARE.has(specifier)) {
      // Names are not checked for libraries: the real ones are in vendor/ and not ours to check.
      const m = new vm.SyntheticModule(["default"], function () { this.setExport("default", {}); });
      BARE.set(specifier, m);
    }
    return BARE.get(specifier);
  }
  if (!specifier.startsWith(".")) throw new Error(`"${specifier}" is not a relative path or a name the import map provides (${[...known].join(", ")})`);
  const from = fileURLToPath(referencing.identifier);
  return moduleFor(fileURLToPath(new URL(specifier, pathToFileURL(from))));
}

const problems = [];
for (const path of files(join(ROOT, "js"))) {
  const name = path.slice(ROOT.length);
  try {
    const m = moduleFor(path);
    if (m.status === "unlinked") await m.link(linker);
  } catch (err) {
    problems.push(`${name}: ${err.message.split("\n")[0]}`);
  }
}

// The service worker is a classic script, not a module.
try { new vm.Script(readFileSync(join(ROOT, "sw.js"), "utf8"), { filename: "sw.js" }); } catch (err) { problems.push(`sw.js: ${err.message}`); }

// Every dynamic import in the app, and the names the import map must provide.
const mapNames = new Set([...readFileSync(join(ROOT, "index.html"), "utf8").matchAll(/^\s*"([\w-]+)":\s*"\.\/"/gm)].map((m) => m[1]));
for (const name of known) if (!mapNames.has(name)) problems.push(`index.html's import map has no "${name}"`);

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`${modules.size} modules and sw.js parse and link.`);
