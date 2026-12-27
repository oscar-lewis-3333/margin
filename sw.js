// Margin's service worker: keeps a copy of the app's own files so the reader
// opens without a connection. Explanations still need the internet.
//
// Rules, chosen so that old and new files can never be mixed:
//   the page itself        always fetched fresh; the kept copy is used only offline
//                          (only at the app's own address: other pages are other files)
//   files with ?v=VERSION  kept for good (a new version has a new address)
//   bundled libraries      kept for good (vendor/<name>-<version>/: the version is in the address)
//   other files of the app fetched fresh; the kept copy is used only offline
// Nothing else is touched: requests to explanation providers pass straight through.
const CACHE = "margin-shell-1"; // another, "margin-pdfs", holds the reader's recent PDFs (js/recent.js): never clear it here
const HOME = new URL("./", self.location.href); // the app's folder
const LIBRARIES = new URL("vendor/", HOME).href;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Keeping is a bonus: with storage full or broken, the file still reaches the page.
async function keep(request, response) {
  if (response && (response.ok || response.type === "opaque")) {
    try {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    } catch { /* not kept this time */ }
  }
  return response;
}
const keptCopy = (key) => caches.match(key, { ignoreVary: true }).catch(() => undefined);

// Kept copy first; otherwise fetch and keep.
async function keptFirst(request) {
  const kept = await keptCopy(request);
  return kept || keep(request, await fetch(request));
}

// Fresh copy first; the kept copy only if the network fails.
async function freshFirst(request) {
  try {
    return await keep(request, await fetch(request));
  } catch (err) {
    const kept = await keptCopy(request);
    if (kept) return kept;
    throw err;
  }
}

// The page: fetched fresh. It is not kept here but by keepVersion, once the files
// it needs are kept: a page kept without them would not open offline.
async function page() {
  try {
    return await fetch(new Request(HOME.href, { cache: "no-cache" }));
  } catch (err) {
    const kept = await keptCopy(HOME.href);
    if (kept) return kept;
    throw err;
  }
}

// Keeps the page that loaded these files, and only then drops the files of
// older versions. Until every file is kept (connection lost, storage full), the
// older page and its files stay as they are, so offline there is always one
// whole version.
async function keepVersion(cache, urls) {
  await keepAll(cache, urls);
  const home = await fetch(HOME.href, { cache: "no-cache" });
  if (!home.ok) return;
  const html = await home.clone().text();
  const version = (html.match(/MARGIN_VERSION = "([^"]+)"/) || [])[1];
  const needed = urls.filter((href) => href.startsWith(HOME.href) && (new URL(href).searchParams.has("v") || href.startsWith(LIBRARIES)));
  // A version published since the page loaded: its files are not these. It is kept at the next visit.
  if (!needed.some((href) => new URL(href).searchParams.get("v") === version)) return;
  for (const href of needed) if (!(await cache.match(href, { ignoreVary: true }))) return;
  await cache.put(HOME.href, home);
  // The library folders this page uses ("vendor/pdfjs-dist-6.5.438/" ...).
  const libraries = [...html.matchAll(/_DIR = "(vendor\/[^"\/]+)"/g)].map((m) => new URL(m[1] + "/", HOME).href);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    const oldApp = url.origin === HOME.origin && url.searchParams.has("v") && url.searchParams.get("v") !== version;
    const oldLibrary = libraries.length && url.href.startsWith(LIBRARIES) && !libraries.some((dir) => url.href.startsWith(dir));
    if (oldApp || oldLibrary) await cache.delete(request);
  }
}

// Fetches and keeps each address of the app's own that is not kept yet, a few at a time.
async function keepAll(cache, urls) {
  const wanted = [];
  for (const href of urls) {
    let url;
    try { url = new URL(href); } catch { continue; }
    const ours = url.origin === HOME.origin && url.pathname.startsWith(HOME.pathname) && !url.pathname.slice(HOME.pathname.length).startsWith("tests/");
    if (!ours) continue;
    if (await cache.match(url.href, { ignoreVary: true })) continue;
    wanted.push(url.href);
  }
  const one = async (href) => {
    try {
      const response = await fetch(href);
      // Stored as a plain, complete copy: Safari will not replay some
      // library responses offline when they are stored as received.
      if (response.ok) {
        await cache.put(href, new Response(await response.arrayBuffer(), {
          status: 200,
          headers: { "Content-Type": response.headers.get("Content-Type") || "application/octet-stream" },
        }));
      }
    } catch { /* not kept this time */ }
  };
  for (let i = 0; i < wanted.length; i += 4) await Promise.all(wanted.slice(i, i + 4).map(one));
}

// The page sends the addresses it loaded before this worker took over, so a
// first visit is enough to open offline next time, and does so at every visit,
// which is when a new version is kept. It later sends the data files
// PDF.js reads only for some documents (character maps, fonts), so those open offline too.
self.addEventListener("message", (event) => {
  const urls = event.data && event.data.keep;
  const data = event.data && event.data.keepData;
  if (Array.isArray(data)) {
    event.waitUntil((async () => keepAll(await caches.open(CACHE), data))().catch(() => { /* not kept this time */ }));
    return;
  }
  if (!Array.isArray(urls)) return;
  event.waitUntil((async () => keepVersion(await caches.open(CACHE), urls))().catch(() => { /* not kept this time */ }));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const ours = url.origin === HOME.origin && url.pathname.startsWith(HOME.pathname);
  if (ours) {
    const path = url.pathname.slice(HOME.pathname.length);
    if (path.startsWith("tests/")) return; // test files are never kept
    // Only the app's own address is the app (with any ?mock=1 or sign-in ?code=).
    // Another page in the folder, such as LICENSE, is itself, kept like any other file.
    if (path === "" || path === "index.html") event.respondWith(page());
    else if (url.searchParams.has("v") || url.href.startsWith(LIBRARIES)) event.respondWith(keptFirst(request));
    else event.respondWith(freshFirst(request));
  }
});
