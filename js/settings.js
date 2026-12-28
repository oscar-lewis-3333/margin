// Settings panel: provider, key, models, reading preferences, and the Testing
// section. Keys live only in this browser's localStorage, one per provider,
// and each is handed only to the provider it belongs to.
import { PROVIDERS, chosenProvider, chooseProvider, getProvider } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { DEFAULT_READER, MODES, CODE_LANGUAGES, STYLES, STYLE_NOTE_CHARS, SUMMARY_LENGTHS, DEFAULT_SUMMARY_LENGTH, SUMMARY_TYPES, DEFAULT_SUMMARY_TYPE, SUMMARY_OWN_CHARS, ownLimitNote, summaryFit, summaryLengthsFor } from "./prompt.js";
import { testing } from "./testing.js";
import { APP_NAME } from "./name.js";
import { keeping, setKeeping } from "./recent.js";

const AUTO_NAME = "margin.autoExplain";
const READER_NAME = "margin.readerLevel";
const STYLE_NAME = "margin.teachingStyle";
const STYLE_NOTE_NAME = "margin.teachingStyleNote";
const SUMMARY_LENGTH_NAME = "margin.summaryLength";
const SUMMARY_TYPE_NAME = "margin.summaryType";
const SUMMARY_OWN_NAME = "margin.summaryOwn";
const CHOOSE_LENGTH_NAME = "margin.chooseSummaryLength";
const MODE_NAME = "margin.mode";
const CHOOSE_NAME = "margin.chooseMode";
// A new name (it was margin.confirmDelete), so asking is on again for everyone
// after the question became a clearer pop-up with its own switch.
const CONFIRM_DELETE_NAME = "margin.askBeforeDelete";
const PICTURE_OVER_PDF_NAME = "margin.pictureOverPdf";
const ANSWER_LANGUAGE_NAME = "margin.answerLanguage";
const CODE_LANGUAGE_NAME = "margin.codeLanguage";
const keyName = (provider) => "margin.key." + provider.id;
const modelName = (provider) => "margin.model." + provider.id;
const deepName = (provider) => "margin.deepModel." + provider.id;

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
export const keyFor = (provider) => read(keyName(provider)) || "";
export const loadKey = () => keyFor(chosenProvider());
// Store a key for one provider (used by the first-run screen). False if the browser refuses.
export function storeKey(provider, key) {
  return write(keyName(provider), key);
}

// The model option in use: the one chosen in Settings for this provider, or its default.
export function modelChoice() {
  const provider = getProvider();
  const id = testing.modelOverride() ?? read(modelName(chosenProvider()));
  return provider.models.find((m) => m.id === id) || provider.models[0];
}
// The "Think harder" model in use, as for modelChoice. Undefined for a provider without a list.
export function deepChoice() {
  const list = getProvider().deepModels || [];
  return list.find((m) => m.id === read(deepName(chosenProvider()))) || list[0];
}

// Automatic: an explanation starts when a highlight is finished. Manual: the
// highlight waits in the panel for a click on "Explain". Automatic is the
// default, except for providers that ration requests, which keep their own setting.
const autoName = (provider) => (provider.manualByDefault ? `${AUTO_NAME}.${provider.id}` : AUTO_NAME);
export function isAutoExplain() {
  const provider = chosenProvider();
  const stored = read(autoName(provider));
  return stored === null ? !provider.manualByDefault : stored !== "0";
}
// Who the explanations are written for, in the reader's own words.
export function readerLevel() {
  return read(READER_NAME) || DEFAULT_READER;
}
// How explanations are taught: { id } from STYLES, and for "other" the
// reader's own description in `note`.
export function teachingStyle() {
  const id = read(STYLE_NAME);
  const style = STYLES.some((s) => s.id === id) ? id : STYLES[0].id;
  return { id: style, note: style === "other" ? read(STYLE_NOTE_NAME) || "" : "" };
}
// How long a new Summary is (an id from SUMMARY_LENGTHS); each summary can then be made shorter or longer.
export function summaryLength() {
  const id = read(SUMMARY_LENGTH_NAME);
  return SUMMARY_LENGTHS.some((l) => l.id === id) ? id : DEFAULT_SUMMARY_LENGTH;
}
// What a new Summary is written as (an id from SUMMARY_TYPES).
export function summaryType() {
  const id = read(SUMMARY_TYPE_NAME);
  return SUMMARY_TYPES.some((t) => t.id === id) ? id : DEFAULT_SUMMARY_TYPE;
}
// The reader's own description of a summary, kept for "Other" (empty: asked for each highlight).
export const summaryOwn = () => (read(SUMMARY_OWN_NAME) || "").replace(/\s+/g, " ").trim().slice(0, SUMMARY_OWN_CHARS);
// Which kind of explanation new highlights get.
export function currentMode() {
  const id = read(MODE_NAME);
  return MODES.some((m) => m.id === id) ? id : MODES[0].id;
}
export function setMode(id) {
  write(MODE_NAME, id);
}
// Highlights wait for a click on one of the kinds, instead of using "Explain as".
export const chooseModeAfter = () => read(CHOOSE_NAME) === "1";
// A Summary waits for a click on its length, instead of using the one in the panel.
export const chooseLengthAfter = () => read(CHOOSE_LENGTH_NAME) === "1";
// Deleting a note (from its marker or its Delete button) asks first, unless turned off.
export const confirmDelete = () => read(CONFIRM_DELETE_NAME) !== "0";
export const setConfirmDelete = (on) => write(CONFIRM_DELETE_NAME, on ? null : "0");
// The language explanations are written in ("" means English).
export const answerLanguage = () => read(ANSWER_LANGUAGE_NAME) || "";
// The language "Test it in ..." writes its program in (an id from CODE_LANGUAGES).
export const codeLanguageChoice = () => {
  const id = read(CODE_LANGUAGE_NAME);
  return CODE_LANGUAGES.some((l) => l.id === id) ? id : CODE_LANGUAGES[0].id;
};
// An enlarged box picture is centred over the PDF (on unless turned off), not the whole window.
export const pictureOverPdf = () => read(PICTURE_OVER_PDF_NAME) !== "0";

// onLanguage(): the code language changed (menus show its name).
// onTiming(): "Show timing on cards" changed (cards gain or lose its buttons).
// onChoices(): what is chosen after each highlight changed (the panel's pickers come or go).
export function initSettings({ onLanguage = () => {}, onTiming = () => {}, onChoices = () => {} } = {}) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("settingsDialog");
  const input = $("keyInput");
  const status = $("settingsStatus");
  const testBtn = $("testKey");
  const providerSelect = $("providerSelect");
  const modelSelect = $("modelChoice");
  const deepSelect = $("deepChoice");
  let keyTest = null;

  function say(text, tone = "") {
    status.textContent = text;
    status.className = "status" + (tone ? " " + tone : "");
  }

  // Free providers first, then the ones that need a paid account.
  for (const [label, free] of [["Free", true], ["Use my own key (paid)", false]]) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const p of PROVIDERS.filter((x) => x.free === free)) {
      group.append(new Option(p.name + (p.recommended ? " (recommended)" : ""), p.id));
    }
    providerSelect.append(group);
  }

  // Fill in everything that depends on the chosen provider.
  function showProvider() {
    const provider = chosenProvider();
    providerSelect.value = provider.id;
    $("providerSummary").textContent = provider.summary || "";
    $("signInRow").hidden = !provider.signIn;
    if (provider.signIn) {
      const can = provider.signIn.available();
      $("signInBtn").textContent = provider.signIn.label;
      $("signInBtn").disabled = !can;
      $("signInNote").textContent = can
        ? "You approve on their site and are brought back here; no key to copy. Any open PDF will need reopening. Or paste a key below."
        : "Signing in needs this page to be opened at an https address or at localhost. Paste a key below instead.";
    }
    $("autoExplain").checked = isAutoExplain();
    $("autoNote").textContent = provider.autoNote || "";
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
    // The provider's own default is the recommended one.
    shown.models.forEach((m, i) => modelSelect.add(new Option(m.label + (i === 0 ? " (recommended)" : ""), m.id)));
    modelSelect.value = modelChoice().id;
    deepSelect.textContent = "";
    const deep = shown.deepModels || [{ id: "", label: shown.deepLabel }];
    deep.forEach((m, i) => deepSelect.add(new Option(m.label + (i === 0 ? " (recommended)" : ""), m.id)));
    deepSelect.value = deepChoice()?.id ?? "";
    deepSelect.disabled = deep.length < 2;
    say(input.value ? "A key is saved in this browser." : "No key saved yet.");
  }

  // key, provider: what to save; by default what is in the box, for the provider chosen now.
  function save(key = input.value.trim(), provider = chosenProvider()) {
    if (!key) { say("Paste your key into the box first.", "bad"); return false; }
    if (!write(keyName(provider), key)) {
      say("This browser wouldn't save the key. Private browsing can cause this.", "bad");
      return false;
    }
    return true;
  }

  // The "Explain it for" box grows to show all of its text.
  const reader = $("readerLevel");
  const fit = (box) => {
    box.style.height = "auto";
    box.style.height = box.scrollHeight + 2 + "px";
  };
  const fitReader = () => fit(reader);
  reader.addEventListener("input", fitReader);

  // Teaching style: a list, and for "Other" a box for the reader's own words,
  // kept even while another style is chosen, so switching back finds it again.
  const styleSelect = $("teachingStyle");
  const styleNote = $("teachingStyleOther");
  styleNote.maxLength = STYLE_NOTE_CHARS;
  for (const s of STYLES) styleSelect.add(new Option(s.label, s.id));
  const showStyle = () => {
    styleSelect.value = teachingStyle().id;
    styleNote.value = read(STYLE_NOTE_NAME) || "";
    styleNote.hidden = styleSelect.value !== "other";
    if (!styleNote.hidden && dialog.open) fit(styleNote); // measured only once it is on screen
  };
  styleSelect.addEventListener("change", () => {
    write(STYLE_NAME, styleSelect.value === STYLES[0].id ? null : styleSelect.value);
    showStyle();
    if (!styleNote.hidden) styleNote.focus();
  });
  styleNote.addEventListener("input", () => {
    write(STYLE_NOTE_NAME, styleNote.value.trim() ? styleNote.value : null);
    fit(styleNote);
  });

  // The summary length can be changed in Settings and at the top of the panel, for each highlight; the two
  // places are kept in step.
  const lengthBoxes = [$("summaryLength"), $("panelSummaryLength")];
  // The lengths the chosen type cannot be written at are greyed out, so the choice cannot be made.
  const showLength = () => {
    const ok = summaryLengthsFor(summaryType());
    for (const box of lengthBoxes) {
      for (const o of box.options) o.disabled = !ok.includes(o.value);
      box.value = summaryFit(summaryType(), summaryLength()).length; // what would be written, if a longer one was kept
    }
  };
  const typeBoxes = [$("summaryType"), $("panelSummaryType")];
  // For "Other": the description, kept even while another type is chosen, so switching back finds it again.
  const ownBox = $("summaryOwn");
  ownBox.maxLength = SUMMARY_OWN_CHARS;
  const showType = () => {
    for (const box of typeBoxes) box.value = summaryType();
    ownBox.hidden = summaryType() !== "other";
    ownBox.value = read(SUMMARY_OWN_NAME) || "";
    if (!ownBox.hidden && dialog.open) fit(ownBox);
    countOwn();
  };
  const countOwn = () => {
    const note = ownBox.hidden ? "" : ownLimitNote(ownBox.value.length);
    $("summaryOwnCount").textContent = note;
    $("summaryOwnCount").hidden = !note;
    $("summaryOwnCount").classList.toggle("full", ownBox.value.length >= SUMMARY_OWN_CHARS);
  };
  ownBox.addEventListener("input", () => {
    write(SUMMARY_OWN_NAME, ownBox.value.trim() ? ownBox.value : null);
    fit(ownBox);
    countOwn();
  });
  for (const box of lengthBoxes) {
    for (const l of SUMMARY_LENGTHS) box.add(new Option(l.label, l.id));
    box.addEventListener("change", (e) => {
      write(SUMMARY_LENGTH_NAME, e.target.value === DEFAULT_SUMMARY_LENGTH ? null : e.target.value);
      showLength();
    });
  }
  showLength();
  for (const box of typeBoxes) {
    for (const t of SUMMARY_TYPES) box.add(new Option(t.label, t.id));
    box.addEventListener("change", (e) => {
      write(SUMMARY_TYPE_NAME, e.target.value === DEFAULT_SUMMARY_TYPE ? null : e.target.value);
      // A type that cannot be written as short as the length chosen takes the nearest length it can.
      const wanted = summaryFit(e.target.value, summaryLength());
      if (wanted.raised) write(SUMMARY_LENGTH_NAME, wanted.length === DEFAULT_SUMMARY_LENGTH ? null : wanted.length);
      showType();
      showLength();
      if (!ownBox.hidden) ownBox.focus();
    });
  }
  showType();

  // focus: "provider" opens with the provider list focused; "switch" with the
  // model list, for a failure that suggests another model; otherwise the key box.
  function open(focus) {
    showProvider();
    $("readerLevel").value = readerLevel();
    showStyle();
    showLength();
    showType();
    $("chooseMode").checked = chooseModeAfter();
    $("chooseSummaryLength").checked = chooseLengthAfter();
    $("confirmDelete").checked = confirmDelete();
    $("pictureOverPdf").checked = pictureOverPdf();
    $("keepRecent").checked = keeping();
    $("keepRecentNote").textContent = "";
    showLanguages();
    $("testTiming").checked = testing.saved.timing();
    $("testPicture").checked = testing.saved.picture();
    $("testEarlier").checked = testing.saved.earlier();
    $("appVersion").textContent = APP_NAME + " version " + (window.MARGIN_VERSION || "unknown");
    $("testing").open = false;
    $("moreSettings").open = focus === "switch"; // the model list is in there
    dialog.showModal();
    fitReader();
    if (!styleNote.hidden) fit(styleNote);
    if (!ownBox.hidden) fit(ownBox);
    (focus === "switch" ? modelSelect : focus === "provider" ? providerSelect : input).focus();
  }

  // A box measures as nothing while the fold is closed.
  $("moreSettings").addEventListener("toggle", () => { if ($("moreSettings").open && !ownBox.hidden) fit(ownBox); });

  // Another tab changed a setting. What is asked goes by what is stored, so the pickers must show it.
  window.addEventListener("storage", (e) => {
    // Or a key would be saved for, and sent to, a provider that this panel does not name.
    if (dialog.open && providerSelect.value !== chosenProvider().id) { keyTest?.abort(); showProvider(); }
    const chosen = [MODE_NAME, SUMMARY_LENGTH_NAME, SUMMARY_TYPE_NAME, SUMMARY_OWN_NAME, CODE_LANGUAGE_NAME, ANSWER_LANGUAGE_NAME, CHOOSE_NAME, CHOOSE_LENGTH_NAME];
    if (e.key !== null && !chosen.includes(e.key)) return;
    showType();
    showLength();
    showLanguages();
    onLanguage();
    onChoices();
  });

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
  deepSelect.addEventListener("change", () => {
    const list = getProvider().deepModels || [];
    write(deepName(chosenProvider()), deepSelect.value === list[0]?.id ? null : deepSelect.value);
  });
  $("showKey").addEventListener("change", (e) => {
    input.type = e.target.checked ? "text" : "password";
  });
  $("autoExplain").addEventListener("change", (e) => write(autoName(chosenProvider()), e.target.checked ? "1" : "0"));
  $("chooseMode").addEventListener("change", (e) => { write(CHOOSE_NAME, e.target.checked ? "1" : null); onChoices(); });
  $("chooseSummaryLength").addEventListener("change", (e) => { write(CHOOSE_LENGTH_NAME, e.target.checked ? "1" : null); onChoices(); });
  $("confirmDelete").addEventListener("change", (e) => setConfirmDelete(e.target.checked));
  // The code language can be changed in Settings and at the top of the panel; the two are kept in step.
  const codeBoxes = [$("codeLanguage"), $("panelCode")];
  const languageBoxes = [$("answerLanguage")];
  const showLanguages = () => {
    for (const box of codeBoxes) box.value = codeLanguageChoice();
    for (const box of languageBoxes) box.value = answerLanguage() || "English";
  };
  for (const box of codeBoxes) {
    for (const l of CODE_LANGUAGES) box.add(new Option(l.label, l.id));
    box.addEventListener("change", (e) => {
      write(CODE_LANGUAGE_NAME, e.target.value === CODE_LANGUAGES[0].id ? null : e.target.value);
      showLanguages();
      onLanguage();
    });
  }
  for (const box of languageBoxes) {
    box.addEventListener("change", (e) => {
      const value = e.target.value.replace(/\s+/g, " ").trim();
      if (!value) { showLanguages(); return; } // only cleared on focus: no change
      write(ANSWER_LANGUAGE_NAME, value && !/^english$/i.test(value) ? value : null);
      showLanguages();
    });
    // Cleared while in use, so the suggestions list every language, not only
    // the ones matching what is shown; left empty, it shows the choice again.
    box.addEventListener("focus", (e) => { e.target.value = ""; });
    box.addEventListener("blur", (e) => { if (!e.target.value.trim()) showLanguages(); });
    // A pick from the suggestions counts at once, without leaving the box.
    box.addEventListener("input", (e) => {
      if (e.inputType === "insertReplacementText" || !e.inputType) e.target.dispatchEvent(new Event("change"));
    });
  }
  showLanguages();
  $("pictureOverPdf").addEventListener("change", (e) => write(PICTURE_OVER_PDF_NAME, e.target.checked ? null : "0"));
  $("keepRecent").addEventListener("change", async (e) => {
    $("keepRecentNote").textContent = "";
    if (await setKeeping(e.target.checked)) return;
    $("keepRecentNote").textContent = `This browser would not let ${APP_NAME} delete its copies. Clearing this site's data in your browser will remove them.`;
  });
  $("signInBtn").addEventListener("click", async () => {
    try {
      await chosenProvider().signIn.start();
    } catch {
      say("The sign-in could not be started in this browser. Paste a key below instead.", "bad");
    }
  });

  // Testing section (development): each control is saved as soon as it changes.
  $("testTiming").addEventListener("change", (e) => { testing.save("timing", e.target.checked); onTiming(); });
  $("testPicture").addEventListener("change", (e) => testing.save("picture", e.target.checked));
  $("testEarlier").addEventListener("change", (e) => testing.save("earlier", e.target.checked));

  $("readerLevel").placeholder = DEFAULT_READER;
  $("readerLevel").addEventListener("change", (e) => {
    const value = e.target.value.replace(/\s+/g, " ").trim(); // one line, however it was typed
    write(READER_NAME, value && value !== DEFAULT_READER ? value : null);
    e.target.value = value || DEFAULT_READER;
    fitReader();
  });
  $("saveKey").addEventListener("click", () => {
    if (save()) say("Key saved in this browser.", "ok");
  });
  // Enter would submit the form, which closes Settings (Close is its submit
  // button) without saving: in the key box it saves instead.
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (save()) say("Key saved in this browser.", "ok");
  });
  $("removeKey").addEventListener("click", () => {
    keyTest?.abort(); // a test that passed would save it again
    write(keyName(chosenProvider()), null);
    input.value = "";
    say("Key removed from this browser.");
  });
  testBtn.addEventListener("click", async () => {
    const key = input.value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); return; }
    const provider = getProvider();
    const owner = chosenProvider(); // whose key it is (getProvider may be the practice one)
    keyTest?.abort();
    keyTest = new AbortController();
    testBtn.disabled = true;
    say("Testing the key…");
    try {
      const note = await provider.testKey(key, keyTest.signal);
      // The key that was tested is saved, even if the box has changed since.
      if (!save(key, owner)) return; // save() has said why
      const changed = input.value.trim() !== key;
      say((changed
        ? "The key you tested works and has been saved. The box has changed since; press Save key to keep that one instead."
        : "This key works. It has been saved.") + (note ? " " + note : ""), "ok");
    } catch (err) {
      if (err?.name !== "AbortError") say(friendlyMessage(err, provider.name), "bad");
    } finally {
      testBtn.disabled = false;
    }
  });
  dialog.addEventListener("close", () => keyTest?.abort());
  $("privacyFromSettings").addEventListener("click", () => $("privacyDialog").showModal());

  // If a provider's sign-in has just sent the person back here, finish it:
  // store the key, choose that provider, and tidy the address.
  async function finishSignIn() {
    const params = new URLSearchParams(location.search);
    if (!params.has("code")) return;
    for (const provider of PROVIDERS.filter((p) => p.signIn)) {
      let key = null;
      let failure = null;
      try { key = await provider.signIn.finish(params); } catch (err) { failure = err; }
      if (!key && !failure) continue;
      params.delete("code");
      params.delete("state");
      history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : "") + location.hash);
      chooseProvider(provider.id);
      if (key) write(keyName(provider), key);
      open();
      if (key) say(`Signed in to ${provider.name}. A key has been saved in this browser.`, "ok");
      else say(`The ${provider.name} sign-in did not complete. Try again, or paste a key below.`, "bad");
      return;
    }
  }
  finishSignIn();

  return { open };
}
