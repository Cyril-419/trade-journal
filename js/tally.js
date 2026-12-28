// After a refresh, the money, percentages and other results on screen count up to where they stand.
// The page itself is already there: only the digits move, and every number keeps its place while they do.
"use strict";

(function () {
  const LENGTH = 1600; // ms, all numbers together
  // Money, percentages, R, "1.33x" and the calendar's short "+1.2k". Names like "50K eval" and dates don't match.
  const RESULT = /(?<![\w.,$])([+\-−]?)(\$?)(\d[\d,]*(?:\.\d+)?)(%|R(?!\w)|x(?!\w)|[kKM](?!\w))?/g;
  const PLAIN = /(?<!of |\/|[\d.,])\d[\d,]*(?:\.\d+)?/g;
  // Where a number with no sign beside it is a result too. In "16 of 20" and "9/20" only the first one counts.
  const PLAIN_IN = ".hero-stat, .card .value, .edge-val, .edge-pts, .edge-ring b, .quick-cell b, .cal-count, .cal-pnl, .c-pts, .bg-cell b, .rank-next b, .rank-stats b, .rank-points, .rank-week";
  // Dates, names, your own writing, fixed rules and the news hold still.
  const NEVER = ".sr-only, .ti-main, .acc-name, .firm-logo, td.setup, .col-account, .st-row > b, .book-item > span, .book-head, .book-body, .plan-row, .review-row, .note-card, .chip-s, .odds-key, .toast, input, textarea, select, #news-page, #settings-page, dialog";

  const plain = new Map();
  const digits = (n, places) => {
    let f = plain.get(places);
    if (!f) plain.set(places, f = new Intl.NumberFormat("en-US", { minimumFractionDigits: places, maximumFractionDigits: places }));
    return f.format(n);
  };

  // Splits a text into fixed words and numbers: ["Net +$", { n: 5302.5, places: 2 }, ""]. Null when nothing in it counts.
  function parts(text, everyNumber = false) {
    const out = [];
    let from = 0;
    for (const m of text.matchAll(everyNumber ? PLAIN : RESULT)) {
      const [sign, dollar, num, unit] = everyNumber ? ["", "", m[0], ""] : m.slice(1);
      if (!everyNumber && !dollar && !unit) continue;
      if (/^[kKM]$/.test(unit || "") && !sign && !dollar) continue;
      const n = Number(num.replace(/,/g, ""));
      if (!n) continue;
      const at = m.index + sign.length + dollar.length;
      out.push(text.slice(from, at), { n, places: (num.split(".")[1] || "").length });
      from = at + num.length;
    }
    return out.length ? [...out, text.slice(from)] : null;
  }
  // The same text with its numbers `k` (0 to 1) of the way there.
  const textAt = (list, k) => list.map((p) => (typeof p === "string" ? p : digits(p.n * k, p.places))).join("");

  if (typeof module !== "undefined") { module.exports = { parts, textAt }; return; }

  let items = new Map(), frame = 0, start = null, active = false, onDone = () => {};
  const progress = (now) => (start === null ? 0 : Math.min(1, (now - start) / LENGTH));
  const ease = (t) => 1 - (1 - t) ** 3;

  // Holds a number's space open while it has fewer digits, so nothing beside it moves.
  function holdWidth(box) {
    if (box.closest("svg") || box.getClientRects().length !== 1) return {};
    const { minWidth, display } = box.style, css = getComputedStyle(box);
    let width = box.getBoundingClientRect().width;
    if (css.display === "table-cell") { // only what its text needs, or the table would share out its columns differently
      const text = document.createRange();
      text.selectNodeContents(box);
      width = text.getBoundingClientRect().width + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    }
    const inline = css.display === "inline";
    return { on() { box.style.minWidth = `${width}px`; if (inline) box.style.display = "inline-block"; }, off() { box.style.minWidth = minWidth; box.style.display = display; } };
  }

  // Finds what's on screen and sets it `k` of the way.
  function gather(k) {
    const root = document.querySelector(".page.active");
    if (!root) return;
    const found = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode());) {
      const mine = items.get(node);
      if (mine && node.data === mine.shown) continue; // already counting
      if (!/\d/.test(node.data)) continue;
      const box = node.parentElement;
      if (box.closest(NEVER) || (box.closest("p") && !node.data.includes(" · "))) continue; // sentences hold still too
      const list = parts(node.data, Boolean(box.closest(PLAIN_IN)));
      if (!list) continue;
      const r = box.getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < innerHeight) found.push([node, { list, final: node.data, hold: holdWidth(box) }]);
    }
    // All measured first, then all changed, so the page is laid out once.
    for (const [node, it] of found) {
      items.get(node)?.hold.off?.();
      it.hold.on?.();
      node.data = it.shown = textAt(it.list, k);
      items.set(node, it);
    }
  }

  function step(now) {
    start ??= now;
    const t = progress(now), k = ease(t);
    for (const [node, it] of items) {
      // Redrawn or changed by something else meanwhile: that one is up to date already.
      if (!node.isConnected || node.data !== it.shown) { it.hold.off?.(); items.delete(node); continue; }
      const text = t < 1 ? textAt(it.list, k) : it.final;
      if (text !== it.shown) node.data = it.shown = text;
      if (t >= 1) it.hold.off?.();
    }
    if (t < 1) { frame = requestAnimationFrame(step); return; }
    items.clear(); active = false; onDone();
  }

  window.Tally = {
    start(done = () => {}) {
      if (FX.reduced() || document.hidden) return;
      cancelAnimationFrame(frame);
      active = true; start = null; onDone = done;
      gather(0);
      frame = requestAnimationFrame(step);
    },
    // Call after drawing the page again: new numbers join in where the others are.
    again() { if (active) gather(ease(progress(performance.now()))); },
    active: () => active,
    LENGTH,
  };
})();
