// Version stamping for Margin. Run from the project folder after changing any
// file the app serves:
//
//   node tools/stamp.mjs           stamp: new version, file list and fingerprint
//   node tools/stamp.mjs --check   change nothing; exit with an error if a file
//                                  changed since the last stamp (used by the tests)
//   node tools/stamp.mjs --served  print the files and folders the app serves
//
// It copies the app's name (APP_NAME at the top of index.html) into the page's
// <title> and into manifest.webmanifest, so the name is changed in one place.
//
// It rewrites the block between "stamp:start" and "stamp:end" in index.html:
//   MARGIN_VERSION      e.g. "2026.12.14-2": the UTC date and a count for that day.
//                       Scripts and the stylesheet are loaded with it in their
//                       address, so browsers never mix old and new files.
//   MARGIN_FINGERPRINT  a digest of every file the app serves (index.html
//                       without this block). A different digest means a file
//                       changed, so the version must change too.
//   MARGIN_APP_FILES    every .js file under js/, which the page maps to
//                       versioned addresses.
//
// Needs only Node.js; the app itself has no build step.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE = join(ROOT, "index.html");
// Everything the app serves. A new top-level file or folder the app uses must
// be added here, or changes to it will not be noticed.
const SERVED = ["index.html", "sw.js", "manifest.webmanifest", "css", "js", "icons", "sample", "vendor"];
// --served: print that list, one a line, and stop (the pre-commit hook copies these, as staged).
if (process.argv.includes("--served")) {
  console.log(SERVED.join("\n"));
  process.exit(0);
}
const BLOCK = /(\/\* stamp:start[\s\S]*?\*\/\n)([\s\S]*?)(\s*\/\* stamp:end \*\/)/;

function files(path) {
  const full = join(ROOT, path);
  if (!existsSync(full)) return [];
  if (statSync(full).isFile()) return [path];
  return readdirSync(full).filter((name) => name !== ".DS_Store").sort()
    .flatMap((name) => files(join(path, name)));
}

let page = readFileSync(PAGE, "utf8");

// ---- the app's name: one line in index.html, copied to <title> and the manifest ----
const MANIFEST = join(ROOT, "manifest.webmanifest");
const appName = (page.match(/window\.APP_NAME = "([^"]+)";/) || [])[1];
if (!appName) {
  console.error('index.html has no window.APP_NAME = "..."; line.');
  process.exit(2);
}
const titled = page.replace(/<title>[^<]*<\/title>/, `<title>${appName}</title>`);
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
const renamed = manifest.name !== appName || manifest.short_name !== appName;
if (titled !== page || renamed) {
  if (process.argv.includes("--check")) {
    console.error(`The app's name is "${appName}" in index.html, but the <title> or manifest.webmanifest still differ. Run: node tools/stamp.mjs`);
    process.exit(1);
  }
  page = titled;
  writeFileSync(PAGE, page);
  writeFileSync(MANIFEST, JSON.stringify({ ...manifest, name: appName, short_name: appName }, null, 2) + "\n");
  console.log(`Name "${appName}" copied into the <title> and manifest.webmanifest.`);
}

const match = page.match(BLOCK);
if (!match) {
  console.error("index.html has no stamp:start ... stamp:end block.");
  process.exit(2);
}

// The digest of every served file, with index.html's stamp block left out.
function fingerprint() {
  const all = SERVED.flatMap(files).map((p) => p.split(sep).join("/")).sort();
  const digest = createHash("sha256");
  for (const path of all) {
    let body = readFileSync(join(ROOT, path));
    if (path === "index.html") body = Buffer.from(page.replace(BLOCK, "$1$3"));
    digest.update(path + "\n" + createHash("sha256").update(body).digest("hex") + "\n");
  }
  return { value: digest.digest("hex").slice(0, 16), count: all.length };
}

const appFiles = files("js").filter((p) => p.endsWith(".js")).map((p) => relative("js", p).split(sep).join("/")).sort();
const found = (name) => (match[2].match(new RegExp(`${name} = ("[^"]*"|\\[[\\s\\S]*?\\])`)) || [])[1];
const current = {
  version: JSON.parse(found("MARGIN_VERSION") || '""'),
  fingerprint: JSON.parse(found("MARGIN_FINGERPRINT") || '""'),
  appFiles: JSON.parse(found("MARGIN_APP_FILES") || "[]"),
};
// The files a library reads only when a document needs them (PDF.js character maps and fonts),
// listed for the page to keep for offline use (see the end
// of index.html). Paths are from the app's folder. Written in vendor/, so it is in the fingerprint.
const libDir = (name) => (page.match(new RegExp(name + ' = "([^"]+)"')) || [])[1];
const pdfjsDir = libDir("PDFJS_DIR");
const dataListPath = join(ROOT, "vendor", "data-files.json");
const dataList = JSON.stringify(
  ["cmaps", "iccs", "standard_fonts", "wasm"].flatMap((d) => files(join(pdfjsDir, d))).map((p) => p.split(sep).join("/")).sort(),
  null, 1) + "\n";
const dataListCurrent = existsSync(dataListPath) && readFileSync(dataListPath, "utf8") === dataList;

// Before the fingerprint is taken, so the list is part of it. --check only compares.
if (!dataListCurrent && !process.argv.includes("--check")) writeFileSync(dataListPath, dataList);
const now = fingerprint();

// The library folders named in index.html must exist.
const missing = [...page.matchAll(/_DIR = "([^"]+)"/g)].map((m) => m[1]).filter((dir) => !existsSync(join(ROOT, dir)));
if (missing.length) {
  console.error("index.html names library folders that do not exist: " + missing.join(", "));
  process.exit(2);
}

const stale = (!dataListCurrent && process.argv.includes("--check")) || now.value !== current.fingerprint || JSON.stringify(appFiles) !== JSON.stringify(current.appFiles);

if (process.argv.includes("--check")) {
  if (stale) {
    console.error(
      `Files changed since version ${current.version} was stamped (fingerprint ${current.fingerprint}, now ${now.value}). ` +
      "Run: node tools/stamp.mjs",
    );
    process.exit(1);
  }
  console.log(`Stamp is current: version ${current.version}, ${now.count} files, fingerprint ${now.value}.`);
  process.exit(0);
}

if (!stale) {
  console.log(`Nothing changed since version ${current.version}; left as it is.`);
  process.exit(0);
}

const d = new Date();
const today = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
const [day, count] = current.version.split("-");
const version = `${today}-${day === today ? Number(count || 0) + 1 : 1}`;

const list = "[\n" + appFiles.map((f) => `      ${JSON.stringify(f)}`).join(",\n") + "\n    ]";
const block =
  `    window.MARGIN_VERSION = ${JSON.stringify(version)};\n` +
  `    window.MARGIN_FINGERPRINT = ${JSON.stringify(now.value)};\n` +
  `    window.MARGIN_APP_FILES = ${list};`;
writeFileSync(PAGE, page.replace(BLOCK, (all, start, body, end) => start + block + end));
console.log(`Stamped version ${version} (was ${current.version}): ${now.count} files, ${appFiles.length} scripts, fingerprint ${now.value}.`);
