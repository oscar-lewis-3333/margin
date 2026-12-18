// Builds the chat under a Hints answer against the fake page, to catch what only running shows:
// a name used before it exists, a button wired to nothing, the typed-working editor left out.
import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { installPage, element } from "./boot/fakedom.mjs";

installPage({ search: "?mock=1" });
const { createChatView } = await import("../js/chatview.js");

const buttons = [];
const makeButton = (label, run) => { const b = element("button"); b.label = label; b.run = run; buttons.push(b); return b; };
const panel = element("div");
const checks = [];
const view = createChatView({
  panel, label: "Hints", makeButton, decorate: () => {}, onSend: () => {}, onStop: () => {}, onClear: () => {},
  attach: { state: () => ({ available: false, note: "No pictures.", max: 3 }), onCheck: (p, t) => checks.push([p.length, t]), openSettings: () => {} },
});

test("the chat builds with the typed-working button, and Check is off until there is working", () => {
  const labels = buttons.map((b) => b.label);
  assert.ok(labels.includes("Text") && labels.includes("Maths") && labels.includes("Maths keypad"), "the strip under the box");
  assert.ok(labels.includes("Check my working"));
  const check = buttons.find((b) => b.label === "Check my working");
  assert.equal(check.disabled, true);
});
test("a check with typed working is drawn with its working, and finishes without a picture", () => {
  view.start("Check my working", false, { typed: false, thumbs: [], working: "x=4\n\\frac{1}{2}" });
  view.finish("Looks right.", "", "Your working: right", { verdict: "correct", working: "x=4" });
  view.show([{ question: "Check my working", answer: "Looks right.", caption: "Your working: right", check: { verdict: "correct", pictures: 0, working: "x=4", reading: "x=4" } }]);
  view.clearWorking();
});

test.after(() => setTimeout(() => process.exit(process.exitCode || 0), 50).unref?.());
