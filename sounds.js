// The sounds when you log a win, a loss or a payout, and your own clips in their place.
// Own clips stay in this browser (IndexedDB) and are never uploaded.
"use strict";
const Sounds = (() => {
  const KINDS = {
    win: { label: "Winning trade", builtIn: "Order filled", max: 7 },
    loss: { label: "Losing trade", builtIn: "FAHHH", max: 7 },
    payout: { label: "Payout", builtIn: "House drop", max: 10 },
  };
  const VERSION = "20261227b", MAX_BYTES = 20_000_000, FADE = 0.35;

  // A new trade's sound. Break even stays quiet.
  const kindFor = (pnl) => (pnl > 0 ? "win" : pnl < 0 ? "loss" : null);

  // Which part of a clip plays: never past its end, never longer than the kind allows.
  function span(kind, duration, start) {
    const from = Math.min(Math.max(0, Number(start) || 0), Math.max(0, duration - 0.5));
    return { from, length: Math.min(KINDS[kind].max, duration - from) };
  }

  let ctx = null, playing = null;
  const cache = new Map(); // "user:kind" -> { buffer, name, start } (name is null for the built-in sound)

  // Phones only allow sound that starts from a tap, so call this in the tap, before any waiting.
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx ||= new AC();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  }

  let dbReady = null;
  function db() {
    dbReady ||= new Promise((ok, no) => {
      const r = indexedDB.open("wdt-sounds", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("clips");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { dbReady = null; no(r.error); };
    });
    return dbReady;
  }
  async function clips(mode, run) {
    const tx = (await db()).transaction("clips", mode), req = run(tx.objectStore("clips"));
    return new Promise((ok, no) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => no(tx.error); });
  }
  const keyOf = (user, kind) => `${user}:${kind}`;
  const ownClip = (user, kind) => clips("readonly", (s) => s.get(keyOf(user, kind))).catch(() => null);

  async function load(user, kind) {
    const key = keyOf(user, kind);
    if (cache.has(key)) return cache.get(key);
    const own = await ownClip(user, kind);
    let bytes = own?.bytes;
    if (!bytes) {
      const res = await fetch(`sounds/${kind}.mp3?v=${VERSION}`);
      if (!res.ok) throw new Error("the sound didn't load");
      bytes = await res.arrayBuffer();
    }
    const sound = { buffer: await unlock().decodeAudioData(bytes.slice(0)), name: own?.name || null, start: own?.start || 0 };
    cache.set(key, sound);
    return sound;
  }

  function stop() {
    if (!playing) return;
    try { playing.stop(); } catch { /* already ended */ }
    playing = null;
  }

  // Never throws: a sound that can't play must not get in the way of saving.
  async function play(user, kind) {
    try {
      if (!KINDS[kind] || !unlock()) return false;
      const { buffer, start } = await load(user, kind);
      stop();
      const { from, length } = span(kind, buffer.duration, start);
      const src = ctx.createBufferSource(), gain = ctx.createGain(), now = ctx.currentTime;
      src.buffer = buffer;
      gain.gain.setValueAtTime(0.8, now);
      gain.gain.setValueAtTime(0.8, now + Math.max(0, length - FADE));
      gain.gain.linearRampToValueAtTime(0, now + length);
      src.connect(gain).connect(ctx.destination);
      src.start(now, from, length);
      playing = src;
      return true;
    } catch (err) { console.warn("Sound not played:", err.message); return false; }
  }

  async function setOwn(user, kind, file) {
    if (file.size > MAX_BYTES) throw new Error("That file is too large (20 MB max).");
    if (!unlock()) throw new Error("This browser can't play sounds.");
    const bytes = await file.arrayBuffer();
    let buffer;
    try { buffer = await ctx.decodeAudioData(bytes.slice(0)); }
    catch { throw new Error("That file has no sound this browser can play. Try an MP3."); }
    const name = file.name.slice(0, 80);
    await clips("readwrite", (s) => s.put({ bytes, name, start: 0 }, keyOf(user, kind)));
    cache.set(keyOf(user, kind), { buffer, name, start: 0 });
  }
  async function setStart(user, kind, start) {
    const own = await ownClip(user, kind);
    if (!own) return;
    const sound = await load(user, kind);
    sound.start = span(kind, sound.buffer.duration, start).from;
    await clips("readwrite", (s) => s.put({ ...own, start: sound.start }, keyOf(user, kind)));
  }
  async function clearOwn(user, kind) {
    await clips("readwrite", (s) => s.delete(keyOf(user, kind)));
    cache.delete(keyOf(user, kind));
  }

  return { KINDS, kindFor, span, unlock, play, stop, ownClip, setOwn, setStart, clearOwn };
})();
if (typeof module !== "undefined") module.exports = Sounds;
