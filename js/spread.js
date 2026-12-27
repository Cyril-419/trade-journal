// The light / dark switch: the new look creeps out of the button like something alive, throwing tendrils ahead of
// itself until it has swallowed the screen. The browser takes one picture of the old look and one of the new
// (a view transition), and only the outline cutting between them moves, so the page isn't redrawn on every frame.
"use strict";

(function (root) {
  const LENGTH = 1400, FRAMES = 40;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // The outline of the spreading colour, frame by frame: [[x, y], ...] around the button, always the same number of points.
  // The last frame covers the whole screen.
  function outlines({ x, y, width, height, points = 480, frames = FRAMES, random = Math.random }) {
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const TAU = Math.PI * 2, count = 15;
    const arms = Array.from({ length: count }, (_, i) => ({
      angle: ((i + (random() - 0.5) * 0.7) / count) * TAU,
      thick: 11 + random() * 24, // half its width, in pixels
      long: (0.16 + random() * 0.3) * reach,
      start: random() * 0.16,
    }));
    const waves = [2, 3, 5, 9].map((n) => ({ n, shift: random() * TAU, size: 0.6 / n + 0.03 }));
    const bend = random() * TAU, side = random() < 0.5 ? -1 : 1;

    return Array.from({ length: frames + 1 }, (_, f) => {
      const t = f / frames;
      // It wells up at the button first, then rushes out.
      const body = 26 * smooth(0, 0.14, t) + reach * 1.12 * Math.pow(smooth(0.06, 1.04, t), 1.25);
      const lively = 1 - smooth(0.72, 1, t); // calms down as it reaches the corners
      return Array.from({ length: points }, (_, p) => {
        const a = (p / points) * TAU;
        const lumps = waves.reduce((sum, w) => sum + w.size * Math.sin(w.n * a + w.shift + t * 5), 0);
        let r = body * (1 + 0.3 * lumps * lively);
        let arm = 0;
        for (const m of arms) {
          const off = Math.abs(((a - m.angle + TAU * 1.5) % TAU) - Math.PI);
          const out = m.long * smooth(0.04 + m.start, 0.5 + m.start, t) * lively;
          const far = off * (body + out * 0.5); // pixels away from the middle of the arm
          // A round-ended finger with a wide foot, so neighbours are joined by webbing.
          arm = Math.max(arm, out * (0.72 * Math.exp(-((far / m.thick) ** 4)) + 0.28 * Math.exp(-((far / (m.thick * 3.2)) ** 2))));
        }
        r += arm;
        if (t === 1) r = Math.max(r, reach * 1.05);
        // Everything further out is turned a little more, which curls the arms without ever crossing them.
        const turned = a + side * 0.3 * Math.sin((r / reach) * 5 + bend) * lively;
        return [x + r * Math.cos(turned), y + r * Math.sin(turned)];
      });
    });
  }

  let running = false;
  // change() puts the new look on the page; it may return a promise for pictures that are still loading.
  async function from({ x, y }, change) {
    if (running) return;
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    running = true;
    document.documentElement.classList.add("spreading");
    try {
      const shift = document.startViewTransition(change);
      shift.ready.then(() => {
        const shapes = outlines({ x, y, width: innerWidth, height: innerHeight });
        const clipPath = shapes.map((s) => `polygon(${s.map(([px, py]) => `${px.toFixed(1)}px ${py.toFixed(1)}px`).join()})`);
        document.documentElement.animate({ clipPath }, { duration: LENGTH, fill: "both", pseudoElement: "::view-transition-new(root)" });
      }).catch(() => {}); // skipped (the tab was hidden, say): the new look is simply there
      await shift.finished;
    } finally {
      document.documentElement.classList.remove("spreading");
      running = false;
    }
  }

  const Spread = { from, outlines };
  if (typeof module !== "undefined" && module.exports) module.exports = Spread;
  else root.Spread = Spread;
})(typeof window !== "undefined" ? window : globalThis);
