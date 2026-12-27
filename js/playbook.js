// Playbook: one page per setup, with its rules, a video and your own results on it.
// No DOM, no storage, so it can be tested with Node.
"use strict";

(function (root) {
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;
  const MAX = { name: 40, about: 200, video: 300, rules: 4000, avoid: 1000 };
  const keyOf = (name) => String(name || "").trim().toLowerCase();

  // { id, name, about, video: a YouTube link, rules: one per line, avoid: one per line }
  function normalize(p = {}) {
    const text = (k) => String(p[k] ?? "").trim().slice(0, MAX[k]);
    return { id: p.id || S.newId(), name: text("name"), about: text("about"), video: text("video"), rules: text("rules"), avoid: text("avoid"), created_at: p.created_at || null, updated_at: p.updated_at || null };
  }

  // The id of a YouTube video, from any of the ways YouTube writes a link. null for anything else.
  function videoId(link) {
    let u;
    try { u = new URL(/^https?:/i.test(link) ? link : `https://${link}`); } catch { return null; }
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1)
      : host === "youtube.com" || host === "youtube-nocookie.com" ? u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] : null;
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  }

  // Lines, each with the moment in the video it's about when it starts with one: "2:13 Wait for the close".
  function lines(text) {
    return String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^\(?((?:\d{1,2}:)?\d{1,3}:\d{2})\)?[\s:.-]+(\S.*)$/);
      return m ? { time: m[1], at: m[1].split(":").reduce((a, n) => a * 60 + Number(n), 0), text: m[2] } : { time: "", at: null, text: l };
    });
  }

  // What's wrong with an entry, or null. `others` are the ones already saved.
  function problem(p, others) {
    if (!p.name) return "Give the setup a name.";
    if (others.some((x) => x.id !== p.id && keyOf(x.name) === keyOf(p.name))) return "You already have a page for that setup.";
    if (p.video && !videoId(p.video)) return "That isn't a YouTube link.";
    return null;
  }

  // Every setup you've written about or traded: { key, name, page (or null), trades, net }. Best first, unused last.
  // Pass trades through Stats.collapseCopies first, so a trade copied to several accounts counts once.
  function list(pages, trades) {
    const all = new Map();
    for (const page of pages) all.set(keyOf(page.name), { key: keyOf(page.name), name: page.name, page, trades: [], net: 0 });
    for (const t of trades) {
      const key = keyOf(t.setup);
      if (!key) continue;
      if (!all.has(key)) all.set(key, { key, name: t.setup.trim(), page: null, trades: [], net: 0 });
      const one = all.get(key);
      one.trades.push(t);
      one.net = S.round2(one.net + S.tradePnl(t));
    }
    return [...all.values()].sort((a, b) => Boolean(b.trades.length) - Boolean(a.trades.length) || b.net - a.net || a.name.localeCompare(b.name));
  }

  const api = { MAX, keyOf, normalize, videoId, lines, problem, list };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Playbook = api;
})(typeof window !== "undefined" ? window : globalThis);
