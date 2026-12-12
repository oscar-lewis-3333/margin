// Settings panel and key storage. The key lives only in this browser's
// localStorage and is handed only to the provider that it belongs to.
import { getProvider } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { DEFAULT_READER, MODES } from "./prompt.js";
import { testing } from "./testing.js";

const KEY_NAME = "margin.key.gemini";
const AUTO_NAME = "margin.autoExplain";
const READER_NAME = "margin.readerLevel";
const MODE_NAME = "margin.mode";

export function loadKey() {
  try { return localStorage.getItem(KEY_NAME) || ""; } catch { return ""; }
}
function storeKey(key) {
  try { localStorage.setItem(KEY_NAME, key); return true; } catch { return false; }
}
function removeKey() {
  try { localStorage.removeItem(KEY_NAME); } catch { /* nothing stored */ }
}

// Automatic (the default): an explanation starts when a highlight is finished.
// Manual: the highlight waits in the panel for a click on "Explain".
export function isAutoExplain() {
  try { return localStorage.getItem(AUTO_NAME) !== "0"; } catch { return true; }
}

// Who the explanations are written for, in the reader's own words.
export function readerLevel() {
  try { return localStorage.getItem(READER_NAME) || DEFAULT_READER; } catch { return DEFAULT_READER; }
}
// Which kind of explanation new highlights get.
export function currentMode() {
  let id = null;
  try { id = localStorage.getItem(MODE_NAME); } catch { /* default */ }
  return MODES.some((m) => m.id === id) ? id : MODES[0].id;
}
export function setMode(id) {
  try { localStorage.setItem(MODE_NAME, id); } catch { /* not kept */ }
}

export function initSettings() {
  const $ = (id) => document.getElementById(id);
  const dialog = $("settingsDialog");
  const input = $("keyInput");
  const status = $("settingsStatus");
  const testBtn = $("testKey");
  let keyTest = null;

  function say(text, tone = "") {
    status.textContent = text;
    status.className = "status" + (tone ? " " + tone : "");
  }

  function save() {
    const key = input.value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); return false; }
    if (!storeKey(key)) {
      say("This browser wouldn't save the key. Private browsing can cause this.", "bad");
      return false;
    }
    return true;
  }

  function open() {
    input.value = loadKey();
    input.type = "password";
    $("showKey").checked = false;
    $("autoExplain").checked = isAutoExplain();
    $("readerLevel").value = readerLevel();
    $("testTiming").checked = testing.saved.timing();
    $("testModel").value = testing.saved.model();
    $("testPicture").checked = testing.saved.picture();
    $("testEarlier").checked = testing.saved.earlier();
    $("appVersion").textContent = "Margin version " + (window.MARGIN_VERSION || "unknown");
    say(input.value ? "A key is saved in this browser." : "No key saved yet.");
    dialog.showModal();
    input.focus();
  }

  $("settingsBtn").addEventListener("click", open);
  $("showKey").addEventListener("change", (e) => {
    input.type = e.target.checked ? "text" : "password";
  });
  $("autoExplain").addEventListener("change", (e) => {
    try { localStorage.setItem(AUTO_NAME, e.target.checked ? "1" : "0"); } catch { /* not kept */ }
  });
  // Testing section (development): each control is saved as soon as it changes.
  for (const v of getProvider().variants || []) $("testModel").add(new Option(v.label, v.id));
  $("testTiming").addEventListener("change", (e) => testing.save("timing", e.target.checked));
  $("testModel").addEventListener("change", (e) => testing.save("model", e.target.value));
  $("testPicture").addEventListener("change", (e) => testing.save("picture", e.target.checked));
  $("testEarlier").addEventListener("change", (e) => testing.save("earlier", e.target.checked));

  $("readerLevel").placeholder = DEFAULT_READER;
  $("readerLevel").addEventListener("change", (e) => {
    const value = e.target.value.trim();
    try {
      if (value && value !== DEFAULT_READER) localStorage.setItem(READER_NAME, value);
      else localStorage.removeItem(READER_NAME);
    } catch { /* not kept */ }
    if (!value) e.target.value = DEFAULT_READER;
  });
  $("saveKey").addEventListener("click", () => {
    if (save()) say("Key saved in this browser.", "ok");
  });
  $("removeKey").addEventListener("click", () => {
    removeKey();
    input.value = "";
    say("Key removed from this browser.");
  });
  testBtn.addEventListener("click", async () => {
    const key = input.value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); return; }
    const provider = getProvider();
    keyTest?.abort();
    keyTest = new AbortController();
    testBtn.disabled = true;
    say("Testing the key…");
    try {
      await provider.testKey(key, keyTest.signal);
      say(save() ? "This key works. It has been saved." : status.textContent, "ok");
    } catch (err) {
      if (err?.name !== "AbortError") say(friendlyMessage(err, provider.name), "bad");
    } finally {
      testBtn.disabled = false;
    }
  });
  dialog.addEventListener("close", () => keyTest?.abort());

  return { open };
}
