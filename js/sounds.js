// The sounds when you log a win, a loss or a payout. Everyone gets the same shared set, kept in
// private storage behind the login. Your own clip, added in Settings, replaces one for you only:
// the part that plays is saved to your private folder in the journal, so it follows your login.
// This browser keeps a copy (IndexedDB), so it starts at once.
"use strict";
const Sounds = (() => {
  const KINDS = {
    win: { label: "Winning trade", max: 7 },
    loss: { label: "Losing trade", max: 7 },
    payout: { label: "Payout", max: 10 },
  };
  const MAX_BYTES = 20_000_000, FADE = 0.35;

  // A new trade's sound. Break even stays quiet.
  const kindFor = (pnl) => (pnl > 0 ? "win" : pnl < 0 ? "loss" : null);

  // Which part of a clip plays: never past its end, never longer than the kind allows.
  function span(kind, duration, start) {
    const from = Math.min(Math.max(0, Number(start) || 0), Math.max(0, duration - 0.5));
    return { from, length: Math.min(KINDS[kind].max, duration - from) };
  }

  let ctx = null, playing = null;
  const cache = new Map(); // "user:kind" -> { buffer, start }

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

  const put = (user, kind, clip) => clips("readwrite", (s) => s.put(clip, keyOf(user, kind)));
  const drop = (user, kind) => { cache.delete(keyOf(user, kind)); return clips("readwrite", (s) => s.delete(keyOf(user, kind))); };

  // Brings this browser's copies in line with the shared set and your own clips. Once per visit.
  const synced = new Map(); // user -> promise
  function sync(user) {
    if (!synced.has(user)) synced.set(user, (async () => {
      const saved = await Store.soundPaths(); // null: solo, or the storage isn't set up yet
      if (!saved) return;
      for (const kind of Object.keys(KINDS)) {
        const own = await ownClip(user, kind), { path, shared } = saved[kind] || {};
        if (own && !own.path && (!path || shared)) continue; // your own clip, saved on this device only
        if (path && own?.path !== path) {
          const bytes = await (await Store.downloadSound(path)).arrayBuffer();
          cache.delete(keyOf(user, kind));
          await put(user, kind, { bytes, name: shared ? "Shared sound" : "Your clip", start: 0, path, shared });
        } else if (!path && own) await drop(user, kind); // removed on another device
      }
    })().catch((err) => { synced.delete(user); console.warn("Sounds not synced:", err.message); }));
    return synced.get(user);
  }

  // Decoding needs no tap, unlike playing, so it can happen ahead of time.
  function decode(bytes) {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    return (Offline ? new Offline(2, 1, 44100) : unlock()).decodeAudioData(bytes.slice(0));
  }

  // Gets every sound ready to play, so logging a trade never waits for one.
  async function warm(user) {
    await sync(user);
    await Promise.all(Object.keys(KINDS).map((kind) => load(user, kind).catch(() => null)));
  }

  // null when no clip has been added for this kind.
  async function load(user, kind) {
    const key = keyOf(user, kind);
    if (cache.has(key)) return cache.get(key);
    // What this browser already has plays at once; only a first visit waits for the download.
    let own = await ownClip(user, kind);
    if (!own) { await sync(user); own = await ownClip(user, kind); }
    if (!own) return null;
    const sound = { buffer: await decode(own.bytes), start: own.start };
    cache.set(key, sound);
    return sound;
  }

  // The part of a clip that plays, as a WAV file.
  function wav(buffer, { from, length }) {
    const rate = buffer.sampleRate, chans = Math.min(2, buffer.numberOfChannels);
    const first = Math.floor(from * rate), n = Math.min(buffer.length - first, Math.floor(length * rate));
    const v = new DataView(new ArrayBuffer(44 + n * chans * 2));
    const text = (at, t) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + n * chans * 2, true); text(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, chans, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * chans * 2, true); v.setUint16(32, chans * 2, true); v.setUint16(34, 16, true);
    text(36, "data"); v.setUint32(40, n * chans * 2, true);
    for (let c = 0; c < chans; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) v.setInt16(44 + (i * chans + c) * 2, Math.max(-1, Math.min(1, data[first + i])) * 32767, true);
    }
    return v.buffer;
  }

  // Keeps the clip here, then saves the part that plays to your login.
  async function save(user, kind, clip, buffer) {
    await sync(user);
    await put(user, kind, clip);
    cache.set(keyOf(user, kind), { buffer, start: clip.start });
    let path;
    try { path = await Store.saveSound(kind, new Blob([wav(buffer, span(kind, buffer.duration, clip.start))], { type: "audio/wav" })); }
    catch (err) { throw new Error("Saved on this device only: " + err.message); }
    if (path) await put(user, kind, { ...clip, path, shared: false });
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
      const sound = await load(user, kind);
      if (!sound) return false;
      const { buffer, start } = sound;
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

  // Hold to confirm: a tone that climbs as the button fills, then a pop. Letting go drops it away.
  let rising = null;
  const LOW = 150, HIGH = 750;
  function holdStart(ms, progress) {
    if (!unlock()) return;
    holdCancel();
    const now = ctx.currentTime, end = now + ms / 1000;
    const from = LOW * (HIGH / LOW) ** progress;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05 + 0.1 * progress, now + 0.04);
    gain.gain.linearRampToValueAtTime(0.18, Math.max(end, now + 0.05));
    gain.connect(ctx.destination);
    const tones = [["sine", 1, 1], ["triangle", 2.01, 0.25]].map(([type, ratio, level]) => {
      const osc = ctx.createOscillator(), mix = ctx.createGain();
      osc.type = type; mix.gain.value = level;
      osc.frequency.setValueAtTime(from * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(HIGH * ratio, end);
      osc.connect(mix).connect(gain);
      osc.start(now);
      osc.stop(end + 1); // in case nothing ever ends it
      return osc;
    });
    rising = { gain, tones };
  }
  function holdCancel(fade = 0.12) {
    if (!rising) return;
    const { gain, tones } = rising, now = ctx.currentTime;
    rising = null;
    for (const p of [gain.gain, ...tones.map((o) => o.frequency)]) {
      const v = p.value;
      p.cancelScheduledValues(now);
      p.setValueAtTime(v, now);
    }
    gain.gain.linearRampToValueAtTime(0, now + fade);
    for (const o of tones) { o.frequency.linearRampToValueAtTime(o.frequency.value * 0.5, now + fade); o.stop(now + fade); }
  }
  function holdPop() {
    holdCancel(0.02);
    if (!unlock()) return;
    const now = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(170, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.5, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now); osc.stop(now + 0.15);
  }

  async function setOwn(user, kind, file) {
    if (file.size > MAX_BYTES) throw new Error("That file is too large (20 MB max).");
    if (!unlock()) throw new Error("This browser can't play sounds.");
    const bytes = await file.arrayBuffer();
    let buffer;
    try { buffer = await ctx.decodeAudioData(bytes.slice(0)); }
    catch { throw new Error("That file has no sound this browser can play. Try an MP3."); }
    await save(user, kind, { bytes, name: file.name.slice(0, 80), start: 0 }, buffer);
  }
  async function setStart(user, kind, start) {
    const own = await ownClip(user, kind);
    if (!own) return;
    const { buffer } = await load(user, kind);
    await save(user, kind, { ...own, start: span(kind, buffer.duration, start).from }, buffer);
  }
  async function clearOwn(user, kind) {
    await sync(user);
    await Store.removeSound(kind);
    await drop(user, kind);
    synced.delete(user); // back to the shared sound
  }

  return { KINDS, kindFor, span, unlock, sync, warm, wav, play, stop, holdStart, holdCancel, holdPop, ownClip, setOwn, setStart, clearOwn };
})();
if (typeof module !== "undefined") module.exports = Sounds;
