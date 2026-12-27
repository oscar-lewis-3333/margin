// The PDFs opened lately: a list with each one's place, and a copy of each so that one click reopens it.
// Kept in this browser only.
//   the list    localStorage, one item per PDF ("margin.recent.<digest>"), so that two tabs never write
//               over each other's, and a page that is closing can still save its place.
//   the copies  the browser's Cache Storage, in a cache of their own. Not in the notes database: a new
//               store there needs a new database version, which a tab running older code would block.
// The list decides: a copy of a PDF that is not listed is deleted.

const ITEM = "margin.recent.";
const CLEARED = "margin.recentCleared"; // a new id at each clearing; an item from before it is ignored
const KEEPING = "margin.keepRecent";
const CACHE = "margin-pdfs";
const MB = 2 ** 20;
const LISTED = 10;
const ONE_COPY = 100 * MB;
const ALL_COPIES = 300 * MB;
const SPARE = 40 * MB; // left free for notes and for the app's own files

const read = (name) => { try { return localStorage.getItem(name); } catch { return null; } };
const write = (name, value) => { try { localStorage.setItem(name, value); return true; } catch { return false; } };
const erase = (name) => { try { localStorage.removeItem(name); } catch { /* nothing kept there */ } };

let tell = () => {};
// fn(): the list changed, in this tab or another.
export function watch(fn) {
  tell = fn;
  window.addEventListener("storage", (e) => { if (e.key === null || /^margin\.(recent|keepRecent)/.test(e.key)) fn(); });
}

// ---- the setting ----
export const keeping = () => read(KEEPING) !== "0";
// Resolves with whether the browser did as asked.
export async function setKeeping(on) {
  if (on) { erase(KEEPING); return true; }
  const saved = write(KEEPING, "0");
  return (await clear()) && saved;
}

// ---- the list ----
const era = () => read(CLEARED) || "";
function item(id) {
  try {
    const r = JSON.parse(read(ITEM + id));
    return r && typeof r.name === "string" && Number.isFinite(r.openedAt) && r.era === era() ? { ...r, id } : null;
  } catch { return null; }
}
const put = ({ id, ...rest }) => write(ITEM + id, JSON.stringify({ ...rest, era: era() }));

function storedIds() {
  const ids = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(ITEM)) ids.push(key.slice(ITEM.length));
    }
  } catch { /* refused: nothing is listed */ }
  return ids;
}
// Newest first.
export const list = () => storedIds().map(item).filter(Boolean).sort((a, b) => b.openedAt - a.openedAt);
export const placeOf = (id) => (id && item(id)?.place) || null;

// A PDF has been shown. sample: Margin's own, which is never copied. Returns whether it is listed.
export function opened({ id, name, size, pages, sample = false }) {
  if (!id || !keeping()) return false;
  const was = item(id);
  const listed = put({ page: 1, place: null, kept: false, ...was, id, name, size, pages, sample, openedAt: Date.now() });
  trim();
  tell();
  return listed;
}
function trim() {
  for (const { id } of list().slice(LISTED)) {
    erase(ITEM + id);
    drop(id).catch(() => { /* tidy() tries again */ });
  }
}
// The reader has moved. page: the one the toolbar shows; place: PDF.js's own, to go back to. Only for a
// PDF that is listed: one removed from the list while it is open stays off it.
export function moved(id, { page, place }) {
  const r = id && item(id);
  if (r) put({ ...r, page, place });
}
const mark = (id, kept) => {
  const r = item(id);
  return !!r && (r.kept === kept || put({ ...r, kept }));
};

// ---- the copies ----
// From the root of the site, not from Margin's folder, which may be renamed.
const at = (id) => new URL("/margin-pdfs/" + id, location.origin).href;
const cache = () => caches.open(CACHE);
async function drop(id) {
  if (globalThis.caches) await (await cache()).delete(at(id));
  mark(id, false);
}
const others = (id) => list().filter((r) => r.kept && r.id !== id);
const isFull = (err) => err?.name === "QuotaExceededError";

// Drops the copies opened longest ago until this many bytes are free of them.
async function dropOldest(bytes, except) {
  for (const r of others(except).reverse()) {
    if (bytes <= 0) return;
    await drop(r.id);
    bytes -= r.size;
  }
}
async function makeRoom(id, size) {
  let total = size;
  for (const r of others(id)) {
    total += r.size;
    if (total > ALL_COPIES) await drop(r.id);
  }
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  if (!quota) return true; // it does not say
  const short = size + SPARE - (quota - usage);
  if (short > others(id).reduce((sum, r) => sum + r.size, 0)) return false; // they would go for nothing
  await dropOldest(short, id);
  return true;
}

// Keeps a copy of a listed PDF. file: anything with arrayBuffer(). Resolves with whether there is one now.
export async function keep(id, file) {
  const listed = id && item(id);
  if (!listed || listed.sample || listed.size > ONE_COPY || !globalThis.caches) return false;
  try {
    const box = await cache();
    if (await box.match(at(id))) return mark(id, true);
    if (!(await makeRoom(id, listed.size))) return false;
    const save = async () => box.put(at(id), new Response(await file.arrayBuffer(), { headers: { "Content-Type": "application/pdf" } }));
    try { await save(); } catch (err) {
      if (!isFull(err) || !others(id).length) return false;
      await dropOldest(listed.size, id);
      await save();
    }
  } catch { return false; }
  if (mark(id, true)) { tell(); return true; }
  await drop(id).catch(() => { /* tidy() tries again */ }); // taken off the list while it was being written
  return false;
}

// The copy, as a Blob, or null if the browser no longer has it.
export async function copyOf(id) {
  let found;
  try { found = await (await cache()).match(at(id)); } catch { return null; }
  if (!found) { mark(id, false); tell(); return null; }
  return found.blob();
}

// Takes a PDF off the list and deletes its copy. done: resolves with whether the copy is gone.
// undo(): puts both back, if still valid(): not once everything has been deleted, or the list turned off.
export function remove(id) {
  const was = item(id);
  if (!was) return null;
  let copy = null;
  const began = era();
  const done = (async () => {
    if (!was.kept) return true;
    copy = await copyOf(id);
    try { await drop(id); return true; } catch { return false; }
  })();
  erase(ITEM + id);
  tell();
  const valid = () => keeping() && era() === began;
  async function undo() {
    await done;
    if (!valid()) { copy = null; return false; }
    if (!item(id)) put({ ...was, kept: false }); // or it has been opened again since
    if (copy) await keep(id, copy);
    copy = null;
    trim();
    tell();
    return true;
  }
  return { done, undo, valid };
}

// Everything: the list, every place and every copy. Resolves with whether the copies are gone.
export async function clear() {
  write(CLEARED, Date.now().toString(36) + Math.random().toString(36).slice(2));
  for (const id of storedIds()) erase(ITEM + id);
  tell();
  if (!globalThis.caches) return true;
  try { await caches.delete(CACHE); return true; } catch { return false; }
}

// A note did not fit: the copies go, as the reader has those files and has the notes nowhere else.
export async function dropCopies() {
  for (const { id } of others()) await drop(id).catch(() => { /* the others may still go */ });
  tell();
}

// At the start: no copy without a row, and each row says whether its copy is there. The browser may have cleared one,
// and a tab closed just after writing one had no time to say so.
export async function tidy() {
  if (!globalThis.caches) return;
  const box = await cache();
  const urls = new Set((await box.keys()).map((request) => request.url));
  const listed = list();
  for (const r of listed) mark(r.id, urls.has(at(r.id)));
  const wanted = new Set(listed.map((r) => at(r.id)));
  for (const url of urls) if (!wanted.has(url)) await box.delete(url);
  tell();
}
