import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

// Runs js/app.js's start-up against a fake page (tests/boot/fakedom.mjs). It cannot show that anything
// looks right, but it does run all the wiring: a module created before something it needs exists
// (a "before initialization" error), a name passed in as undefined, a handler registered on nothing.
test("app.js starts: its modules are created and wired in a working order", () => {
  const out = execFileSync(process.execPath, ["--no-warnings", "--experimental-loader", "./tests/boot/loader.mjs", "tests/boot/run.mjs"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(out, /app\.js started/);
});
