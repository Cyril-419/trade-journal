// The small pill that says there is a new update, and its patch notes.
// updates.json lists the updates, newest first. The "update" tag in index.html says which one this page is.
// To announce one: add it at the top of updates.json and put its id in that tag, in the same change.
"use strict";

(() => {
  const MAX_NOTES = 3;

  // What to show: "refresh" (this page is old), "updated" (it's new, but the notes haven't been read), or nothing.
  // Ids are dates, so the later one is also the bigger one.
  function pick(updates, mine, seen) {
    const latest = updates[0]?.id;
    if (!latest || latest === seen) return null;
    const notes = updates.filter((u) => !seen || u.id > seen).flatMap((u) => u.notes).slice(0, MAX_NOTES);
    if (latest > mine) return { kind: "refresh", latest, notes };
    return latest === mine ? { kind: "updated", latest, notes } : null;
  }

  if (typeof module !== "undefined") { module.exports = { pick, MAX_NOTES }; return; }

  const SEEN_KEY = "wdt-update-seen", EVERY = 10 * 60_000;
  const mine = document.querySelector('meta[name="update"]').content;
  const read = (key) => { try { return localStorage.getItem(key); } catch { return mine; } }; // storage off: only a refresh is worth a message
  let seen = read(SEEN_KEY), checkedAt = 0, now = null;
  const markSeen = (id) => { seen = id; try { localStorage.setItem(SEEN_KEY, id); } catch { /* storage disabled */ } };
  // Someone's first time here: nothing is new to them.
  if (!seen && !read(SETTINGS_KEY)) markSeen(mine);

  const box = $("#updatePill");
  const hide = () => { box.classList.add("hidden"); box.replaceChildren(); };
  const close = () => { markSeen(now.latest); hide(); };
  const closeBtn = () => el("button", { class: "icon-btn update-x", type: "button", "aria-label": "Close", onclick: close }, icon("x"));
  const refreshBtn = () => el("button", { class: "btn primary", type: "button", onclick: () => { if (!stillSaving()) location.reload(); } }, "Refresh");

  function showPill() {
    const old = now.kind === "refresh";
    box.classList.remove("open", "hidden");
    box.replaceChildren(
      el("b", {}, old ? "New update" : "Journal updated"),
      el("button", { class: old ? "update-link" : "btn", type: "button", onclick: showNotes }, old ? "What's new" : "See what's new"),
      ...(old ? [refreshBtn()] : []), closeBtn());
  }

  function showNotes() {
    const old = now.kind === "refresh";
    markSeen(now.latest); // so they don't come up again after the refresh
    const main = old ? refreshBtn() : el("button", { class: "btn primary", type: "button", onclick: close }, "Got it");
    box.classList.add("open");
    box.replaceChildren(
      el("div", { class: "update-head" }, el("b", {}, "What's new"), closeBtn()),
      el("ul", {}, now.notes.map((n) => el("li", {}, el("b", {}, n.title), el("span", {}, n.text)))),
      main);
    main.focus({ preventScroll: true });
  }

  async function check() {
    if (document.hidden || Date.now() - checkedAt < 60_000) return;
    checkedAt = Date.now();
    try {
      const res = await fetch("updates.json", { cache: "no-store" });
      if (!res.ok) return;
      const next = pick(await res.json(), mine, seen);
      if (!next || (next.latest === now?.latest && next.kind === now.kind)) return; // already up, or nothing to say
      now = next;
      showPill();
    } catch { /* offline: the next check will do */ }
  }

  check();
  document.addEventListener("visibilitychange", check);
  setInterval(check, EVERY);
})();
