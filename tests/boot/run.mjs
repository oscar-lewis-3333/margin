// Starts js/app.js against the fake page and reports whether it finished its start-up.
// Run with the loader:  node --experimental-loader ./tests/boot/loader.mjs tests/boot/run.mjs
import { installPage } from "./fakedom.mjs";

const page = installPage();
const problems = [];
process.on("unhandledRejection", (err) => problems.push("unhandled rejection: " + (err?.stack || err)));
try {
  await import("../../js/app.js");
} catch (err) {
  console.error("app.js failed while starting:\n" + (err?.stack || err));
  process.exit(1);
}
await new Promise((r) => setTimeout(r, 50)); // anything started at load gets to run
if (page.documentElement.dataset.ready !== "1") problems.push("app.js did not reach its ready mark");
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log("app.js started: its modules were created and wired.");
process.exit(0); // the storage channels would keep Node waiting
