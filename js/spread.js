// The light / dark switch: the new look wells up under the button and floods the screen like thick liquid. Drops jump
// ahead of it, and stretch and melt together with it as it reaches them. The browser takes one picture of the old look
// and one of the new (a view transition), and only the outline cutting between them moves, so the page isn't redrawn.
"use strict";

(function (root) {
  const LENGTH = 1200, FRAMES = 72;
  const between = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const smooth = (a, b, x) => { const t = between(a, b, x); return t * t * (3 - 2 * t); };

  // The liquid, frame by frame: the main pool and its drops, as circles.
  function pools({ x, y, width, height, frames = FRAMES, random = Math.random }) {
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const small = Math.min(width, height);
    const poolAt = (t) => small * 0.05 * smooth(0, 0.16, t) + reach * 1.15 * Math.pow(between(0.08, 1, t), 1.9);
    // One drop somewhere in each part of the screen, so they never bunch up.
    const across = width > height ? 4 : 2, down = width > height ? 2 : 4;
    const drops = [];
    for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
      const tx = ((i + 0.2 + random() * 0.6) / across) * width, ty = ((j + 0.2 + random() * 0.6) / down) * height;
      const far = Math.hypot(tx - x, ty - y);
      const reached = 0.08 + 0.92 * Math.pow(far / (reach * 1.15), 1 / 1.9); // when the pool gets there
      drops.push({ dx: tx - x, dy: ty - y, size: small * (0.035 + random() * 0.05), leaves: reached * 0.42, lands: reached * 0.8 });
    }
    return Array.from({ length: frames + 1 }, (_, f) => {
      const t = f / frames;
      const list = [[x, y, poolAt(t)]];
      for (const d of drops) {
        if (t <= d.leaves) continue;
        const go = 1 - (1 - between(d.leaves, d.lands, t)) ** 3; // quick off the edge, then slows to a stop
        list.push([x + d.dx * go, y + d.dy * go, d.size * (0.5 + 0.5 * go)]);
      }
      return list;
    });
  }

  // The outline around all the circles, with necks of liquid between those that are close: an SVG path.
  function outline(circles, { width, height }) {
    const cell = Math.max(9, Math.sqrt((width * height) / 5000)), neck = Math.min(width, height) * 0.13;
    const cols = Math.ceil(width / cell) + 3, rows = Math.ceil(height / cell) + 3; // one cell more on every side
    const depth = new Float32Array((cols + 1) * (rows + 1));
    for (let r = 0, k = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, k++) {
      const px = (c - 1) * cell, py = (r - 1) * cell;
      let d = Infinity;
      for (const [cx, cy, size] of circles) {
        const e = Math.sqrt((px - cx) ** 2 + (py - cy) ** 2) - size; // much quicker than Math.hypot, and this runs a lot
        const h = Math.max(0, neck - Math.abs(d - e)) / neck;
        d = Math.min(d, e) - (h > 0 ? h * h * neck * 0.25 : 0);
      }
      // The liquid stops just past the screen, so every outline closes.
      depth[k] = r === 0 || c === 0 || r === rows || c === cols ? Math.max(d, 1) : d;
    }
    // Walk the grid: each cell the edge passes through gives a piece of outline, with the liquid on its right.
    const next = new Map(), spots = new Map();
    const w = cols + 1;
    const cross = (p, q) => {
      const a = Math.min(p, q), b = Math.max(p, q), id = a * 2 + (b - a === 1 ? 0 : 1);
      if (!spots.has(id)) {
        const m = depth[a] / (depth[a] - depth[b]), ax = a % w, ay = (a - ax) / w;
        spots.set(id, b - a === 1 ? [(ax - 1 + m) * cell, (ay - 1) * cell] : [(ax - 1) * cell, (ay - 1 + m) * cell]);
      }
      return id;
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const k = r * w + c, corners = [k, k + 1, k + w + 1, k + w], wet = corners.map((i) => depth[i] < 0);
      const enter = [], leave = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        if (wet[i] === wet[j]) continue;
        (wet[i] ? leave : enter).push(cross(corners[i], corners[j]));
      }
      leave.forEach((id, i) => next.set(id, enter[i]));
    }
    let path = "";
    while (next.size) {
      const loop = [];
      for (let id = next.keys().next().value; next.has(id);) { loop.push(spots.get(id)); const to = next.get(id); next.delete(id); id = to; }
      // Curves through the middle of every piece, so no corners show.
      const n = (v) => v.toFixed(1), mid = (p, q) => `${n((p[0] + q[0]) / 2)} ${n((p[1] + q[1]) / 2)}`;
      path += `M${mid(loop.at(-1), loop[0])}`;
      loop.forEach((p, i) => { path += `Q${n(p[0])} ${n(p[1])} ${mid(p, loop[(i + 1) % loop.length])}`; });
      path += "Z";
    }
    return path || "M0 0Z";
  }

  let running = false;
  // change() puts the new look on the page; it may return a promise for pictures that are still loading.
  async function from({ x, y }, change) {
    if (running) return;
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    running = true;
    let flow;
    document.documentElement.classList.add("spreading");
    try {
      const screen = { width: innerWidth, height: innerHeight };
      // Each outline is shown as it is until the next one: drops split and merge, so there is nothing to blend between.
      const frames = pools({ x, y, ...screen }).map((circles) => ({ clipPath: `path(evenodd, "${outline(circles, screen)}")`, easing: "steps(1)" }));
      const shift = document.startViewTransition(change);
      shift.ready.then(() => {
        flow = document.documentElement.animate(frames, { duration: LENGTH, fill: "both", pseudoElement: "::view-transition-new(root)" });
      }).catch(() => {}); // skipped (the tab was hidden, say): the new look is simply there
      await shift.finished;
    } finally {
      flow?.cancel(); // or it would still be there, already full, when the next switch starts
      document.documentElement.classList.remove("spreading");
      running = false;
    }
  }

  const Spread = { from, pools, outline };
  if (typeof module !== "undefined" && module.exports) module.exports = Spread;
  else root.Spread = Spread;
})(typeof window !== "undefined" ? window : globalThis);
