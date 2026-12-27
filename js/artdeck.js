// Which picture goes behind the share card. Every picture shows once before any of them comes back.
"use strict";

(function (root) {
  // `list` is every picture, `tone` is up, down or flat, and `seen` is the ids already shown, oldest first.
  // Wins get triumph, losses get suffering. A flat day can get either.
  function next(list, tone, seen, random = Math.random) {
    const fits = list.filter((a) => tone === "flat" || a.tone === tone);
    if (!fits.length) return { art: null, seen };
    const shown = new Set(seen);
    let left = fits.filter((a) => !shown.has(a.id)), kept = seen;
    if (!left.length) { // all seen: start over, but never with the one that was just up
      const ids = new Set(fits.map((a) => a.id)), last = [...seen].reverse().find((id) => ids.has(id));
      kept = seen.filter((id) => !ids.has(id));
      left = fits.length > 1 ? fits.filter((a) => a.id !== last) : fits;
    }
    const art = left[Math.floor(random() * left.length)];
    return { art, seen: [...kept, art.id] };
  }

  const ArtDeck = { next };
  if (typeof module !== "undefined" && module.exports) module.exports = ArtDeck;
  else root.ArtDeck = ArtDeck;
})(typeof window !== "undefined" ? window : globalThis);
