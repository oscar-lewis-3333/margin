// What Margin keeps in this browser between visits, in its own IndexedDB
// database ("margin"). Nothing here is ever sent anywhere.
//   notes   one record per explanation: the document it belongs to, where the
//           lines are, the lines, the answer, and when.
//   answers saved answers, looked up by a digest of the exact request, so an
//           identical request is answered from here and costs nothing.
// Keys and settings are not here; they stay in localStorage (settings.js).

const DB_NAME = "margin";
const DB_VERSION = 1;
const MAX_ANSWERS = 400; // oldest saved answers are dropped past this

let opening = null;
function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      if (!("indexedDB" in globalThis)) return reject(new Error("no IndexedDB"));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const d = request.result;
        const notes = d.createObjectStore("notes", { keyPath: "id" });
        notes.createIndex("byDoc", "docId");
        const answers = d.createObjectStore("answers", { keyPath: "key" });
        answers.createIndex("bySaved", "savedAt");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("storage refused"));
      request.onblocked = () => reject(new Error("storage blocked by another tab"));
    });
    opening.catch(() => { opening = null; });
  }
  return opening;
}

// Runs fn(store) in one transaction and resolves with fn's IDBRequest result.
async function run(storeName, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const result = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(result && "result" in result ? result.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("storage aborted"));
  });
}

// ---- notes ----
export const notesFor = (docId) => run("notes", "readonly", (s) => s.index("byDoc").getAll(docId));
export const saveNote = (note) => run("notes", "readwrite", (s) => s.put(note));
export const deleteNote = (id) => run("notes", "readwrite", (s) => s.delete(id));
export const countNotes = () => run("notes", "readonly", (s) => s.count());

// ---- saved answers ----
export const savedAnswer = (key) => run("answers", "readonly", (s) => s.get(key));
export async function saveAnswer(key, value) {
  await run("answers", "readwrite", (s) => s.put({ ...value, key, savedAt: Date.now() }));
  // Keep the store bounded: drop the oldest beyond the limit.
  const total = await run("answers", "readonly", (s) => s.count());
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
export async function deleteEverything() {
  await run("notes", "readwrite", (s) => s.clear());
  await run("answers", "readwrite", (s) => s.clear());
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
