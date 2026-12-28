// What Margin keeps in this browser between visits, in its own IndexedDB
// database ("margin"). Nothing here is ever sent anywhere.
//   notes   one record per explanation: the document it belongs to, where the
//           lines are, the lines, the answer, and when.
//   answers saved answers, looked up by a digest of the exact request, so an
//           identical request is answered from here and costs nothing.
//           It also holds one record that is not an answer, DELETED_ALL: a
//           random id, replaced by each "Delete all". A tab saves only while
//           the id is the one it knows, so nothing from before a deletion can
//           be written back. (Not a store of its own: that needs a new database
//           version, which a tab running older code would block.)
// Keys and settings are not here; they stay in localStorage (settings.js).

const DB_NAME = "margin";
const DB_VERSION = 1;
const MAX_ANSWERS = 400; // oldest saved answers are dropped past this
const DELETED_ALL = "deleted-all"; // never a request's key: those are hex digests

let makeRoom = null;
// fn(): asked for room when a note does not fit, before it is tried once more.
export const whenFull = (fn) => { makeRoom = fn; };

let known; // the DELETED_ALL id this tab knows (null: never deleted)
let onDeleted = () => {};
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("margin.deleted-all") : null;
const noteChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("margin.note-changed") : null;

let opening = null;
function db() {
  if (!opening) {
    const mine = opening = new Promise((resolve, reject) => {
      if (!("indexedDB" in globalThis)) return reject(new Error("no IndexedDB"));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const d = request.result;
        const notes = d.createObjectStore("notes", { keyPath: "id" });
        notes.createIndex("byDoc", "docId");
        const answers = d.createObjectStore("answers", { keyPath: "key" });
        answers.createIndex("bySaved", "savedAt");
      };
      request.onsuccess = () => {
        // Learnt before anything is read or saved through this connection.
        const d = request.result;
        const tx = d.transaction("answers", "readonly");
        const mark = tx.objectStore("answers").get(DELETED_ALL);
        tx.oncomplete = () => {
          if (known === undefined) known = mark.result?.id ?? null;
          resolve(d);
        };
        tx.onabort = () => reject(tx.error || new Error("storage refused"));
      };
      request.onerror = () => reject(request.error || new Error("storage refused"));
      request.onblocked = () => reject(new Error("storage blocked by another tab"));
    });
    const drop = () => { if (opening === mine) opening = null; };
    mine.then((d) => { d.onclose = drop; }, drop);
  }
  return opening;
}
// fn(d): work on the open database. A browser may close it by itself (the site's data cleared, or, in Safari, a
// spell in the background), and then nothing more is saved through it: the work is done once more on a new one.
async function onDb(fn) {
  const mine = db();
  const d = await mine;
  try { return await fn(d); } catch (err) {
    if (err?.name !== "InvalidStateError" && err?.name !== "UnknownError") throw err;
    if (opening === mine) opening = null;
    return fn(await db());
  }
}

// Runs fn(store) in one transaction and resolves with fn's IDBRequest result.
const run = (storeName, mode, fn) => onDb((d) =>
  new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const result = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(result && "result" in result ? result.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("storage aborted"));
  }));

// A save: checked against DELETED_ALL in the transaction that writes it, so
// no deletion can fall between the check and the write.
// change(stored): for a note, what to write given what is stored now, in the
// same transaction, so no other tab's save falls in between.
// Resolves with what was written, or null if refused.
async function save(storeName, record, change) {
  let expected = known; // as it was when the save was asked for, not when it runs, and the same for both tries
  await db();
  if (expected === undefined) expected = known;
  const once = () => onDb((d) => saveOnce(d, storeName, record, change, expected));
  try {
    return await once();
  } catch (err) {
    if (storeName !== "notes" || !makeRoom || err?.name !== "QuotaExceededError") throw err;
    await makeRoom();
    return once();
  }
}
async function saveOnce(d, storeName, record, change, expected) {
  let written = null;
  const refused = await new Promise((resolve, reject) => {
    const tx = d.transaction([...new Set([storeName, "answers"])], "readwrite");
    let stale = false;
    let failure = null;
    const put = (make) => {
      try {
        const value = make();
        tx.objectStore(storeName).put(value);
        written = value;
      } catch (err) { failure = err; tx.abort(); }
    };
    const mark = tx.objectStore("answers").get(DELETED_ALL);
    mark.onsuccess = () => {
      // No id at all is not a "Delete all", which leaves one: the browser has emptied its storage.
      stale = !!mark.result && mark.result.id !== expected;
      if (stale) return;
      if (!change) { put(() => record); return; }
      const stored = tx.objectStore(storeName).get(record.id);
      stored.onsuccess = () => put(() => change(stored.result));
    };
    tx.oncomplete = () => resolve(stale);
    tx.onerror = (e) => reject(e.target?.error || tx.error); // the request's: the transaction has none yet
    tx.onabort = () => reject(failure || tx.error || new Error("storage aborted"));
  });
  if (refused) await catchUp(); // this tab had not heard of the deletion
  return refused ? null : written;
}

// Adopts a deletion made in another tab, and has the app forget what it held.
async function catchUp() {
  const id = (await run("answers", "readonly", (s) => s.get(DELETED_ALL)))?.id ?? null;
  if (id === null || id === known) return;
  known = id; // in the same breath as forgetting, so old work never saves under the new id
  onDeleted();
}
// fn: called when another tab has deleted everything.
export function watchDeletions(fn) {
  onDeleted = fn;
  if (channel) channel.onmessage = () => catchUp().catch(() => fn());
  db().catch(() => { /* no storage: reported when a note is saved */ });
}

// ---- notes ----
export const notesFor = (docId) => run("notes", "readonly", (s) => s.index("byDoc").getAll(docId));
// How many notes a document has, and how many sections of flashcards, which are kept as notes too.
export async function tallyFor(docId) {
  const list = await notesFor(docId);
  const cards = list.filter((note) => note.selection?.section).length;
  return { notes: list.length - cards, cards };
}
export const noteById = (id) => run("notes", "readonly", (s) => s.get(id));
export async function saveNote(note, change) {
  const written = await save("notes", note, change);
  if (written) noteChannel?.postMessage(note.id);
  return written;
}
export async function deleteNote(id) {
  await run("notes", "readwrite", (s) => s.delete(id));
  noteChannel?.postMessage(id);
}
// fn(id): another tab has saved or deleted that note.
export function watchNotes(fn) {
  if (noteChannel) noteChannel.onmessage = (e) => fn(e.data);
}
export const countNotes = () => run("notes", "readonly", (s) => s.count());

// ---- saved answers ----
export const savedAnswer = (key) => run("answers", "readonly", (s) => s.get(key));
export async function saveAnswer(key, value) {
  await save("answers", { ...value, key, savedAt: Date.now() });
  // Keep the store bounded: drop the oldest beyond the limit.
  const total = await run("answers", "readonly", (s) => s.index("bySaved").count()); // leaves out DELETED_ALL
  if (total <= MAX_ANSWERS) return;
  await run("answers", "readwrite", (s) => {
    let extra = total - MAX_ANSWERS;
    const cursor = s.index("bySaved").openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c || extra <= 0) return;
      c.delete();
      extra--;
      c.continue();
    };
  });
}

// Everything Margin has saved (notes and answers), for "Delete all".
// One transaction, so it deletes all of it or none; then the other tabs are told.
export async function deleteEverything() {
  const id = newId();
  await onDb((d) => new Promise((resolve, reject) => {
    const tx = d.transaction(["notes", "answers"], "readwrite");
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("storage aborted"));
    try {
      tx.objectStore("notes").clear();
      tx.objectStore("answers").clear();
      tx.objectStore("answers").put({ key: DELETED_ALL, id });
    } catch (err) {
      tx.abort(); // otherwise the part already asked for would still be committed
      reject(err);
    }
  }));
  known = id;
  channel?.postMessage("deleted");
}

// Asks the browser not to clear this storage on its own when space runs low.
// Browsers decide for themselves; refusal is not an error.
export function askToKeep() {
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not offered */ }
}

// ---- digests ----
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

// The document's identity: a SHA-256 digest of the file's bytes, so a renamed
// or moved copy of the same PDF finds its notes. Null if the browser cannot
// compute it (pages served without https or localhost).
export async function fileDigest(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}
export async function textDigest(text) {
  if (!globalThis.crypto?.subtle) return null;
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export const newId = () =>
  globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
