// A copy of the journal on this device, so a refresh can show it at once and then check for anything new.
// Only the shared journal needs it: solo mode already lives in this browser. The copy belongs to one login. Signing
// out deletes it, and so does another login coming in.
"use strict";

(function () {
  const VERSION = new URL(document.currentScript.src).search; // an update to the app starts a new copy, so its shape always fits
  const OUTDATED = "wdt-kept-outdated", WEEK = 7 * 86_400_000;
  const on = window.Store?.mode === "cloud" && Boolean(window.indexedDB);
  let opened = null, timer = 0, visit = 0, writes = 0, source = null;

  const db = () => opened ||= new Promise((res, rej) => {
    const r = indexedDB.open("wdt-journal", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("copies");
    r.onsuccess = () => res(r.result);
    r.onerror = () => { opened = null; rej(r.error); };
  });
  const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const table = (d, mode) => d.transaction("copies", mode).objectStore("copies");

  // The copy for this login, or null. Never holds the page up for long: some browsers can stall here.
  async function load(id) {
    if (!on) return null;
    const read = async () => {
      const d = await db();
      const others = (await done(table(d, "readonly").getAllKeys())).filter((k) => k !== id);
      for (const k of others) table(d, "readwrite").delete(k);
      if (localStorage.getItem(OUTDATED)) return null; // something was saved after this copy was made
      const copy = await done(table(d, "readonly").get(id));
      return copy?.version === VERSION && Date.now() - copy.at < WEEK ? copy.data : null;
    };
    try { return await Promise.race([read(), new Promise((res) => setTimeout(res, 500, null))]); } catch (e) { console.warn("No copy of the journal here:", e.message); return null; }
  }

  // Soon, not now, so it never gets in the way of a tap. source() gives { id, data }, or null when there is nothing whole to keep.
  function saveSoon() {
    if (!on || !source) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = visit, before = writes;
      try {
        const d = await db();
        if (mine !== visit || before !== writes) return;
        const copy = source();
        if (!copy) return;
        await done(table(d, "readwrite").put({ version: VERSION, at: Date.now(), data: copy.data }, copy.id));
        if (mine === visit && before === writes) localStorage.removeItem(OUTDATED);
      } catch (e) { console.warn("Couldn't keep a copy of the journal:", e.message); }
    }, 300);
  }

  async function clear() {
    visit++;
    clearTimeout(timer);
    if (!on) return;
    try { await done(table(await db(), "readwrite").clear()); } catch (e) { console.warn("Couldn't delete the copy of the journal:", e.message); }
  }

  // Every change you save makes the copy outdated until a new one is made. `writes` also tells a download that
  // was under way that it may have missed the change.
  function wrote() {
    writes++;
    try { localStorage.setItem(OUTDATED, "1"); } catch { /* storage disabled: then there is no login to come back to either */ }
  }
  if (on) {
    for (const name of Object.keys(window.Store).filter((n) => /^(save|delete|remove|set)[A-Z]/.test(n) && !/Sound|Screenshot/.test(n))) {
      const act = window.Store[name];
      window.Store[name] = async function (...args) {
        wrote();
        try { return await act.apply(this, args); } finally { wrote(); saveSoon(); }
      };
    }
  }

  window.Kept = { load, saveSoon, clear, visit: () => visit, writes: () => writes, from: (fn) => { source = fn; } };
})();
