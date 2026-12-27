// Keeps the car pictures and the news globe on the device, so they show at once instead of asking the server again on every visit.
// It answers for those files only. Everything else (the app, your trades) goes to the network as if this wasn't here.
"use strict";

const CACHE = "car-pictures";
const DAY = 86_400_000;
const isKept = (url) => url.origin === self.location.origin && url.searchParams.has("c") && /\/((cars\/.+|cybertruck|earth-day|earth-night)\.webp|world\.json)$/.test(url.pathname);

async function refresh(request) {
  const res = await fetch(request.url, { cache: "no-cache" });
  if (res.status !== 200) return res;
  const copy = res.clone(), cache = await caches.open(CACHE);
  await cache.delete(request.url, { ignoreSearch: true }); // an older version of the same picture
  await cache.put(request.url, copy);
  return res;
}

async function answer(event) {
  const kept = await caches.open(CACHE).then((c) => c.match(event.request.url)).catch(() => null);
  if (!kept) return refresh(event.request).catch(() => fetch(event.request));
  // Checked once a day in the background, in case a picture was saved while a new version was going live.
  if (Date.now() - Date.parse(kept.headers.get("date")) > DAY) event.waitUntil(refresh(event.request).catch(() => {}));
  return kept;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET" && isKept(new URL(event.request.url))) event.respondWith(answer(event));
});
