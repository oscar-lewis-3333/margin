import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test("every module parses and every import resolves to a name the other file exports", () => {
  const out = execFileSync(process.execPath, ["--no-warnings", "--experimental-vm-modules", join(ROOT, "tests/linkcheck.mjs")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(out, /modules and sw\.js parse and link/);
});

test("tools and tests parse (node --check)", () => {
  for (const f of ["tools/stamp.mjs", "tests/check_voice.mjs", "tests/linkcheck.mjs", "tests/loader.mjs"]) execFileSync(process.execPath, ["--check", join(ROOT, f)]);
});

test("the manifest is valid JSON with what a browser needs to install the app", () => {
  const m = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.ok(m.name && m.short_name && m.start_url && m.display);
  for (const icon of m.icons || []) assert.ok(existsSync(join(ROOT, icon.src)), `icon ${icon.src} exists`);
});

test("every file the page and the service worker name exists", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  for (const m of html.matchAll(/(?:href|src)="((?!https?:|#|data:|mailto:)[^"?]+)(?:\?[^"]*)?"/g)) {
    assert.ok(existsSync(join(ROOT, m[1])), `index.html names ${m[1]}, which is missing`);
  }
  for (const dir of [...html.matchAll(/_DIR = "([^"]+)"/g)].map((m) => m[1])) assert.ok(existsSync(join(ROOT, dir)), `${dir} is missing`);
});

test("every element id the scripts look up with $(...) exists in index.html", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const files = ["app.js", "settings.js", "welcome.js", "sidebar.js", "thumbs.js", "chatview.js", "compare.js"];
  const missing = [];
  for (const f of files) {
    const src = readFileSync(join(ROOT, "js", f), "utf8");
    for (const m of src.matchAll(/\$\("([\w-]+)"\)/g)) if (!ids.has(m[1])) missing.push(`${f}: $("${m[1]}")`);
    for (const m of src.matchAll(/getElementById\("([\w-]+)"\)/g)) if (!ids.has(m[1])) missing.push(`${f}: getElementById("${m[1]}")`);
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("every js file under js/ is listed in the stamp, so the import map can load it", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const listed = new Set([...html.slice(html.indexOf("MARGIN_APP_FILES")).matchAll(/"([\w/.-]+\.js)"/g)].map((m) => m[1]));
  const found = [];
  (function walk(dir, prefix) {
    for (const n of readdirSync(dir)) {
      if (statSync(join(dir, n)).isDirectory()) walk(join(dir, n), prefix + n + "/");
      else if (n.endsWith(".js")) found.push(prefix + n);
    }
  })(join(ROOT, "js"), "");
  assert.deepEqual(found.filter((f) => !listed.has(f)), [], "run: node tools/stamp.mjs");
});
