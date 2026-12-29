// Gets the car pictures early, so a car is already there when its screen opens.
// Loads in the head, before the styles and the rest of the app, so today's pictures start downloading first.
"use strict";

(function () {
  const KEY = "wdt-cars"; // the last car settings on this device, readable before you are signed in
  const url = (path) => path + Cars.VERSION;
  const homePics = (car, theme) => (theme === "light" ? car.light : car);
  const startPic = (car) => `cars/start/${car.id}.webp`;
  const pagePic = (id, theme) => `cars/${theme === "light" ? "light/close" : "close"}/${id}.webp`;
  // Light mode's sunlit court, behind the car: one picture for Home, one for the other pages. place.css puts them in place.
  const placePic = (page) => `cars/light/place/${page === "home" ? "home" : "page"}.webp`;
  for (const page of ["home", "page"]) document.documentElement.style.setProperty(`--place-${page}`, `url("${new URL(url(placePic(page)), document.baseURI)}")`);
  const held = new Map(); // pictures being fetched, or fetched and not used yet

  // The same picture asked for twice is one download.
  function get(path, priority = "auto") {
    let img = held.get(path);
    if (!img) {
      img = new Image();
      img.fetchPriority = priority;
      img.onerror = () => held.delete(path); // so the next ask tries again
      img.src = url(path);
      held.set(path, img);
    }
    return img;
  }

  let saved = "";
  function remember({ theme, carWeek, carAlways }) {
    const next = JSON.stringify({ theme, carWeek, carAlways });
    if (next === saved) return;
    saved = next;
    try { localStorage.setItem(KEY, next); } catch { /* storage disabled: the default car is fetched early instead */ }
  }

  // Once you are in and nothing else is loading: put every picture you are about to see on this device, one at a time.
  let warmed = "";
  async function warm(settings, pageCars) {
    const { theme } = settings, other = theme === "light" ? "dark" : "light", now = new Date();
    const today = Cars.forDate(settings, now), next = Cars.forDate(settings, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    const set = (car) => [startPic(car), homePics(car, theme).src, homePics(car, theme).ink];
    const places = [placePic("home"), placePic("page")];
    const list = [...set(today), ...(theme === "light" ? places : [])];
    if (!navigator.connection?.saveData) {
      // The other look too, so a switch between light and dark has its cars ready.
      list.push(...pageCars.map((id) => pagePic(id, theme)), ...set(next), homePics(today, other).src, homePics(today, other).ink, ...pageCars.map((id) => pagePic(id, other)), ...places);
    }
    const key = list.join();
    if (key === warmed) return;
    warmed = key;
    try {
      if (navigator.serviceWorker) await navigator.serviceWorker.register("cars-sw.js").then(() => navigator.serviceWorker.ready);
      // The app's own files too, so a refresh doesn't have to ask for each of them.
      for (const n of document.querySelectorAll("script[src], link[rel=stylesheet]")) await fetch(n.src || n.href, { priority: "low" });
    } catch (e) { console.warn("Files can't be kept on this device:", e.message); }
    for (const path of new Set(list)) {
      if (warmed !== key) return; // the theme or the car changed: a newer list took over
      try { await (await fetch(url(path), { priority: "low" })).blob(); } catch { warmed = ""; return; } // offline: try again next time
    }
  }

  let last = {};
  try { last = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* the default car */ }
  const today = Cars.forDate(last, new Date());
  const first = get(startPic(today), "high").decode().catch(() => {});
  first.then(() => { const pics = homePics(today, last.theme); get(pics.src); get(pics.ink); if (last.theme === "light") get(placePic("home")); });

  window.CarPics = { url, homePics, startPic, pagePic, placePic, get, drop: (path) => held.delete(path), first, remember, warm };
})();
