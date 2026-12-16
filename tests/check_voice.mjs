// Fails if a recorded answer in tests/highlights.md talks about the text
// instead of teaching the idea. Run with: node tests/check_voice.mjs
// (The browser tests apply the same word list to the practice provider's answers.)
import { readFileSync } from "node:fs";

export const BANNED = /\b(highlighted|passage|selected|crux|rungs?)\b|\bI (?:treat|read) (?:them|the lines|it) as\b/i;

const file = new URL("./highlights.md", import.meta.url);
const lines = readFileSync(file, "utf8").split("\n");
let heading = "";
let answers = 0;
const problems = [];
lines.forEach((line, i) => {
  if (line.startsWith("## ")) heading = line.slice(3).trim();
  if (!line.startsWith(">")) return; // recorded answers are the quoted lines
  const text = line.replace(/^>\s?/, "");
  if (!text.trim() || text.trim() === "paste the answer here") return;
  answers++;
  const hit = text.match(BANNED);
  if (hit) problems.push(`${heading}, line ${i + 1}: contains "${hit[0]}"`);
});

if (problems.length) {
  console.error("Voice check FAILED:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`Voice check passed: ${answers} recorded answer line(s), none mention the text as text.`);
