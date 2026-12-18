// The start screen: a one-minute route to a free key, the sample PDF, and the
// short privacy note. Shown whenever no document is open.
import { PROVIDERS, chooseProvider, chosenProvider, getProvider, isMock } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { loadKey, storeKey } from "./settings.js";

const SAMPLE = "sample/why-averaging-smooths.pdf";
const $ = (id) => document.getElementById(id);

// openFile(file): open a PDF. openSettings(focus): open the Settings panel.
export function initWelcome({ openFile, openSettings }) {
  const free = PROVIDERS.find((p) => p.recommended) || PROVIDERS[0]; // the free route: Gemini
  $("setupLink").href = free.keyUrl;

  // Show the key steps only while the provider in use has no key.
  function refresh() {
    const provider = chosenProvider();
    const needsKey = !isMock && !loadKey();
    $("setup").hidden = !needsKey;
    $("setupDone").hidden = needsKey || isMock;
    $("setupDone").textContent = `Ready: explanations will come from ${provider.name}. You can change this in Settings.`;
  }
  refresh();
  $("settingsDialog").addEventListener("close", refresh);

  const say = (text, tone = "") => {
    $("setupStatus").textContent = text;
    $("setupStatus").className = "status" + (tone ? " " + tone : "");
  };
  let testing = false;
  async function saveAndTest() {
    const key = $("setupKey").value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); $("setupKey").focus(); return; }
    if (testing) return; // Enter pressed again while the first test runs
    testing = true;
    $("setupSave").disabled = true;
    say("Testing the key…");
    try {
      // Test the free provider itself, and choose it only once its key works: a wrong key
      // must not change which provider the person had picked.
      await (isMock ? getProvider() : free).testKey(key);
      if (!storeKey(free, key)) {
        say("This browser wouldn't save the key. Private browsing can cause this.", "bad");
        return;
      }
      chooseProvider(free.id);
      $("setupKey").value = "";
      say("");
      refresh();
      $("sampleBtn").focus();
    } catch (err) {
      say(friendlyMessage(err, free.name), "bad");
    } finally {
      $("setupSave").disabled = false;
      testing = false;
    }
  }
  $("setupSave").addEventListener("click", saveAndTest);
  $("setupKey").addEventListener("keydown", (e) => { if (e.key === "Enter") saveAndTest(); });
  $("setupOwn").addEventListener("click", () => openSettings("provider"));

  $("chooseBtn").addEventListener("click", () => $("fileInput").click());
  $("openBtn").addEventListener("click", () => $("fileInput").click());
  $("sampleBtn").addEventListener("click", async () => {
    const error = $("openError");
    error.hidden = true;
    $("sampleBtn").disabled = true;
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error("missing");
      openFile(new File([await res.blob()], "Why averaging smooths (sample).pdf", { type: "application/pdf" }));
    } catch {
      error.textContent = "The sample couldn't be loaded. Check your connection, or choose a PDF of your own.";
      error.hidden = false;
    } finally {
      $("sampleBtn").disabled = false;
    }
  });

  // Privacy details, with each provider's own position.
  const list = $("privacyProviders");
  for (const p of PROVIDERS) {
    const item = document.createElement("li");
    const name = document.createElement("b");
    name.textContent = p.name + (p.free ? " (free)" : " (paid)") + ": ";
    item.append(name, document.createTextNode(p.privacy || ""));
    list.append(item);
  }
  $("privacyOpen").addEventListener("click", () => $("privacyDialog").showModal());

  return { refresh };
}
