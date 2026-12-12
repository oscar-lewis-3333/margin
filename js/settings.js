// Settings panel: provider, key, model, reading preferences, and the Testing
// section. Keys live only in this browser's localStorage, one per provider,
// and each is handed only to the provider it belongs to.
import { PROVIDERS, chosenProvider, chooseProvider, getProvider } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { DEFAULT_READER, MODES } from "./prompt.js";
import { testing } from "./testing.js";

const AUTO_NAME = "margin.autoExplain";
const READER_NAME = "margin.readerLevel";
const MODE_NAME = "margin.mode";
const keyName = (provider) => "margin.key." + provider.id;
const modelName = (provider) => "margin.model." + provider.id;

const read = (name) => {
  try { return localStorage.getItem(name); } catch { return null; }
};
const write = (name, value) => {
  try {
    if (value === null || value === "") localStorage.removeItem(name);
    else localStorage.setItem(name, value);
    return true;
  } catch {
    return false;
  }
};

// The key for the provider chosen in Settings.
export function loadKey() {
  return read(keyName(chosenProvider())) || "";
}

// The model option in use: the one chosen in Settings for this provider, or its default.
export function modelChoice() {
  const provider = getProvider();
  const id = testing.modelOverride() ?? read(modelName(chosenProvider()));
  return provider.models.find((m) => m.id === id) || provider.models[0];
}

// Automatic (the default): an explanation starts when a highlight is finished.
// Manual: the highlight waits in the panel for a click on "Explain".
export function isAutoExplain() {
  return read(AUTO_NAME) !== "0";
}
// Who the explanations are written for, in the reader's own words.
export function readerLevel() {
  return read(READER_NAME) || DEFAULT_READER;
}
// Which kind of explanation new highlights get.
export function currentMode() {
  const id = read(MODE_NAME);
  return MODES.some((m) => m.id === id) ? id : MODES[0].id;
}
export function setMode(id) {
  write(MODE_NAME, id);
}

export function initSettings() {
  const $ = (id) => document.getElementById(id);
  const dialog = $("settingsDialog");
  const input = $("keyInput");
  const status = $("settingsStatus");
  const testBtn = $("testKey");
  const providerSelect = $("providerSelect");
  const modelSelect = $("modelChoice");
  let keyTest = null;

  function say(text, tone = "") {
    status.textContent = text;
    status.className = "status" + (tone ? " " + tone : "");
  }

  // Free providers first, then the ones that need a paid account.
  for (const [label, free] of [["Free", true], ["Paid (your own account)", false]]) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const p of PROVIDERS.filter((x) => x.free === free)) group.append(new Option(p.name, p.id));
    providerSelect.append(group);
  }

  // Fill in everything that depends on the chosen provider.
  function showProvider() {
    const provider = chosenProvider();
    providerSelect.value = provider.id;
    $("keyLabel").textContent = `${provider.name} key` + (provider.free ? " (free)" : "");
    $("keyLink").href = provider.keyUrl;
    $("keyLink").textContent = provider.keyUrl.replace(/^https:\/\//, "");
    $("keyHelp").textContent = provider.keyHelp;
    $("keyOwner").textContent = provider.name;
    input.value = loadKey();
    input.type = "password";
    $("showKey").checked = false;
    modelSelect.textContent = "";
    const shown = getProvider(); // the practice provider lists its own models
    shown.models.forEach((m, i) => modelSelect.add(new Option(m.label + (i === 0 ? " (default)" : ""), m.id)));
    modelSelect.value = modelChoice().id;
    $("deepLabel").textContent = shown.deepLabel;
    say(input.value ? "A key is saved in this browser." : "No key saved yet.");
  }

  function save() {
    const key = input.value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); return false; }
    if (!write(keyName(chosenProvider()), key)) {
      say("This browser wouldn't save the key. Private browsing can cause this.", "bad");
      return false;
    }
    return true;
  }

  // focus: "provider" opens with the provider list focused (after a failure
  // that suggests switching); otherwise the key box.
  function open(focus) {
    showProvider();
    $("autoExplain").checked = isAutoExplain();
    $("readerLevel").value = readerLevel();
    $("testTiming").checked = testing.saved.timing();
    $("testPicture").checked = testing.saved.picture();
    $("testEarlier").checked = testing.saved.earlier();
    $("appVersion").textContent = "Margin version " + (window.MARGIN_VERSION || "unknown");
    dialog.showModal();
    (focus === "provider" ? providerSelect : input).focus();
  }

  $("settingsBtn").addEventListener("click", () => open());
  providerSelect.addEventListener("change", () => {
    keyTest?.abort();
    chooseProvider(providerSelect.value);
    showProvider();
  });
  modelSelect.addEventListener("change", () => {
    const provider = getProvider();
    // The default is stored as "no choice", so a later change of default is picked up.
    write(modelName(chosenProvider()), modelSelect.value === provider.models[0].id ? null : modelSelect.value);
  });
  $("showKey").addEventListener("change", (e) => {
    input.type = e.target.checked ? "text" : "password";
  });
  $("autoExplain").addEventListener("change", (e) => write(AUTO_NAME, e.target.checked ? "1" : "0"));

  // Testing section (development): each control is saved as soon as it changes.
  $("testTiming").addEventListener("change", (e) => testing.save("timing", e.target.checked));
  $("testPicture").addEventListener("change", (e) => testing.save("picture", e.target.checked));
  $("testEarlier").addEventListener("change", (e) => testing.save("earlier", e.target.checked));

  $("readerLevel").placeholder = DEFAULT_READER;
  $("readerLevel").addEventListener("change", (e) => {
    const value = e.target.value.trim();
    write(READER_NAME, value && value !== DEFAULT_READER ? value : null);
    if (!value) e.target.value = DEFAULT_READER;
  });
  $("saveKey").addEventListener("click", () => {
    if (save()) say("Key saved in this browser.", "ok");
  });
  $("removeKey").addEventListener("click", () => {
    write(keyName(chosenProvider()), null);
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
