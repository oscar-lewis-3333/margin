// The start screen: the sample PDF, a one-minute route to a free key, and the
// short privacy note. Shown whenever no document is open. The key steps also open in a window over a PDF.
import { PROVIDERS, chooseProvider, chosenProvider, getProvider, isMock } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { keyFor, loadKey, storeKey } from "./settings.js";
import { SAMPLE } from "./sample.js";

const $ = (id) => document.getElementById(id);

// openFile(file): open a PDF. pickFile(): ask the reader for one. openSettings(focus): open the Settings panel.
// onKey(provider, had): a key was saved here, or (had) one saved before is now the one in use.
export function initWelcome({ openFile, pickFile, openSettings, onKey }) {
  const free = PROVIDERS.find((p) => p.recommended) || PROVIDERS[0]; // the free route: Gemini
  $("setupLink").href = free.keyUrl;

  // The key steps show only while the provider in use has no key. Then the sample, which needs none, comes before them,
  // and the reader's own PDFs, which do, after.
  function refresh() {
    const provider = chosenProvider();
    const needsKey = !isMock && !loadKey();
    const back = !$("recent").hidden; // they have opened PDFs here before
    $("setup").hidden = !needsKey;
    $("tryNow").hidden = !needsKey;
    $(needsKey ? "tryRow" : "startRow").prepend($("sampleBtn"));
    $("startTitle").textContent = needsKey ? "Open your own PDF" : back ? "Open something else" : "Open something to read";
    $("ownNote").hidden = !needsKey;
    $("chooseBtn").classList.toggle("primary", back); // who has been here before wants their own
    $("sampleBtn").classList.toggle("primary", !back);
    $("privacyStart").textContent = needsKey ? "Once you add a key, what" : "What";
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
  let waiting = null; // what the reader wanted a key for, while the window is open
  async function saveAndTest() {
    const key = $("setupKey").value.trim();
    if (!key) { say("Paste your key into the box first.", "bad"); $("setupKey").focus(); return; }
    if (testing) return; // Enter pressed again while the first test runs
    testing = true;
    const before = chosenProvider();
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
      $("setupKey").value = "";
      // They have chosen another provider since, or have Settings open on one: it stays, or the key
      // they are giving there would be saved for, and sent to, this one.
      if (chosenProvider() !== free && (chosenProvider() !== before || $("settingsDialog").open)) {
        say(`This ${free.name} key works and has been saved. ${chosenProvider().name} is still the one in use.`, "ok");
        return;
      }
      chooseProvider(free.id);
      say("");
      const then = waiting; // none if they closed the window while the key was being tested
      keyDialog.close();
      refresh();
      if (!$("emptyState").hidden) $("sampleBtn").focus();
      onKey(free);
      then?.();
    } catch (err) {
      say(friendlyMessage(err, free.name), "bad");
    } finally {
      $("setupSave").disabled = false;
      testing = false;
    }
  }
  $("setupSave").addEventListener("click", saveAndTest);
  $("setupKey").addEventListener("keydown", (e) => { if (e.key === "Enter") saveAndTest(); });
  $("setupOwn").addEventListener("click", () => { keyDialog.close(); openSettings("provider"); });

  // The same steps in a window over the PDF, so that nothing on the page is lost. There is one set of them: it is moved.
  const keyDialog = $("keyDialog");
  const home = document.createComment("the key steps");
  $("setup").before(home);
  function openSetup(then) {
    waiting = then;
    $("keySteps").append($("setup"));
    $("setup").hidden = false;
    keyDialog.showModal();
  }
  keyDialog.addEventListener("close", () => { waiting = null; home.after($("setup")); refresh(); });
  // What to offer a reader who has no key. One who has chosen another provider is not moved off it unasked.
  // then(): what it is wanted for, done once there is one.
  function keyActions(then) {
    const run = () => {
      if (!keyFor(free)) { openSetup(then); return; }
      chooseProvider(free.id); // its key was saved before: nothing to ask for
      refresh();
      onKey(free, true);
      then?.();
    };
    if (chosenProvider() === free) return [{ label: "Get a free key", run }];
    return [{ label: "Open Settings", run: () => openSettings() }, { label: `Use ${free.name} free instead`, run }];
  }

  $("chooseBtn").addEventListener("click", () => pickFile());
  $("openBtn").addEventListener("click", () => pickFile());
  async function openSample() {
    $("sampleBtn").disabled = true;
    // Handed over before it is fetched, so that a PDF chosen meanwhile still wins.
    await openFile({
      name: SAMPLE.name,
      type: "application/pdf",
      arrayBuffer: async () => {
        const res = await fetch(SAMPLE.url).catch(() => null);
        if (!res?.ok) throw new Error("The sample couldn't be loaded. Check your connection, or choose a PDF of your own.");
        return res.arrayBuffer();
      },
    });
    $("sampleBtn").disabled = false;
  }
  $("sampleBtn").addEventListener("click", openSample);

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

  return { refresh, openSample, keyActions };
}
