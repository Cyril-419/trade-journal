// Keeps the car pictures, the share card pictures, the firm logos, the news globe and the app's own files on the device, so they show at once instead of asking
// the server again on every visit. It answers for those files only. The page itself (index.html), which says which
// version of each file to use, and your trades always go to the network as if this wasn't here.
"use strict";

const CACHE = "car-pictures";
const DAY = 86_400_000, MINUTES = 600_000;

// How long a kept file is trusted before it is checked again in the background. 0: not ours to keep.
function trust(url) {
  if (url.origin !== self.location.origin) return 0;
  if (url.searchParams.has("c") && /\/(((cars|art|firms)\/.+|earth-day|earth-night)\.webp|cars\/3d\/[a-z]+\.bin|world\.json)$/.test(url.pathname)) return DAY;
  if (url.searchParams.has("v") && /\.(js|css)$/.test(url.pathname)) return MINUTES;
  return /\/vendor\/[^/]+\.(js|ttf|woff2)$/.test(url.pathname) ? DAY : 0; // their version is in their name
}

async function refresh(request) {
  const res = await fetch(request.url, { cache: "no-cache" });
  if (res.status !== 200) return res;
  const copy = res.clone(), cache = await caches.open(CACHE);
  await cache.delete(request.url, { ignoreSearch: true }); // an older version of the same file
  await cache.put(request.url, copy);
  return res;
}

async function answer(event, age) {
  const kept = await caches.open(CACHE).then((c) => c.match(event.request.url)).catch(() => null);
  if (!kept) return refresh(event.request).catch(() => fetch(event.request));
  // In case a file was saved while a new version was going live.
  if (!(Date.now() - Date.parse(kept.headers.get("date")) < age)) event.waitUntil(refresh(event.request).catch(() => {}));
  return kept;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const age = event.request.method === "GET" ? trust(new URL(event.request.url)) : 0;
  if (age) event.respondWith(answer(event, age));
});
