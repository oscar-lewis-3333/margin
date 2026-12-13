// Margin's service worker: keeps a copy of the app's own files so the reader
// opens without a connection. Explanations still need the internet.
//
// Rules, chosen so that old and new files can never be mixed:
//   the page itself        always fetched fresh; the kept copy is used only offline
//   files with ?v=VERSION  kept for good (a new version has a new address)
//   pinned library files   kept for good (their version is in the address)
//   other files of the app fetched fresh; the kept copy is used only offline
// Nothing else is touched: requests to explanation providers pass straight through.
const CACHE = "margin-shell-1";
const LIBRARIES = "https://cdn.jsdelivr.net/npm/";
const HOME = new URL("./", self.location.href); // the app's folder

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function keep(request, response) {
  if (response && (response.ok || response.type === "opaque")) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

// Kept copy first; otherwise fetch and keep.
async function keptFirst(request) {
  const kept = await caches.match(request, { ignoreVary: true });
  return kept || keep(request, await fetch(request));
}

// Fresh copy first; the kept copy only if the network fails.
async function freshFirst(request, key = request) {
  try {
    const fresh = await fetch(request);
    return await keep(key, fresh);
  } catch (err) {
    const kept = await caches.match(key, { ignoreVary: true });
    if (kept) return kept;
    throw err;
  }
}

// The page: fetched fresh, and when a new version arrives the files of older
// versions are dropped.
async function page() {
  const response = await freshFirst(new Request(HOME.href, { cache: "no-cache" }), HOME.href);
  if (response.ok && !response.bodyUsed) {
    response.clone().text().then(async (html) => {
      const version = (html.match(/MARGIN_VERSION = "([^"]+)"/) || [])[1];
      if (!version) return;
      const cache = await caches.open(CACHE);
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        if (url.origin === HOME.origin && url.searchParams.has("v") && url.searchParams.get("v") !== version) {
          await cache.delete(request);
        }
      }
    }).catch(() => {});
  }
  return response;
}

// The page sends the addresses it loaded before this worker took over, so a
// first visit is enough to open offline next time.
self.addEventListener("message", (event) => {
  const urls = event.data && event.data.keep;
  if (!Array.isArray(urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      const home = await fetch(HOME.href, { cache: "no-cache" });
      if (home.ok) await cache.put(HOME.href, home);
    } catch { /* not kept this time */ }
    for (const href of urls) {
      let url;
      try { url = new URL(href); } catch { continue; }
      const ours = url.origin === HOME.origin && url.pathname.startsWith(HOME.pathname) && !url.pathname.slice(HOME.pathname.length).startsWith("tests/");
      if (!ours && !url.href.startsWith(LIBRARIES)) continue;
      if (await cache.match(url.href, { ignoreVary: true })) continue;
      try {
        const response = await fetch(url.href, ours ? {} : { mode: "cors" });
        // Stored as a plain, complete copy: Safari will not replay some
        // library responses offline when they are stored as received.
        if (response.ok) {
          await cache.put(url.href, new Response(await response.arrayBuffer(), {
            status: 200,
            headers: { "Content-Type": response.headers.get("Content-Type") || "application/octet-stream" },
          }));
        }
      } catch { /* not kept this time */ }
    }
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const ours = url.origin === HOME.origin && url.pathname.startsWith(HOME.pathname);
  if (ours) {
    const path = url.pathname.slice(HOME.pathname.length);
    if (path.startsWith("tests/")) return; // test files are never kept
    if (request.mode === "navigate" || path === "" || path === "index.html") event.respondWith(page());
    else if (url.searchParams.has("v")) event.respondWith(keptFirst(request));
    else event.respondWith(freshFirst(request));
  } else if (url.href.startsWith(LIBRARIES)) {
    event.respondWith(keptFirst(request));
  }
});
