// The garage on the Payouts page: every $10,000 in payouts unlocks a car. Which ones are yours and how far the next one is. No DOM.
"use strict";

(function (root) {
  const EACH = 10000;
  const FIRST = 0.3; // your first payout always fills the whole front of the car, however small it is
  const CARS = [ // in the order they unlock. Each needs its model and small picture in cars/3d/
    { id: "aventador", name: "Aventador" },
    { id: "laferrari", name: "LaFerrari" },
    { id: "revuelto", name: "Revuelto" },
    { id: "chiron", name: "Chiron" },
  ];
  const VERSION = "?c=ea3eafc78a"; // changes when a file in cars/3d/ does, so devices fetch the new one
  const sum = (payouts) => Math.round(payouts.reduce((a, p) => a + (Number(p.amount) || 0), 0) * 100) / 100;

  // total: everything paid out. own: cars unlocked. into: dollars towards the next one.
  function standing(payouts) {
    const total = Math.max(0, sum(payouts)), own = Math.min(CARS.length, Math.floor(total / EACH));
    return { total, own, into: own === CARS.length ? 0 : Math.round((total - own * EACH) * 100) / 100 };
  }
  // How much of car number i is solid, 0 to 1.
  function fill({ own, into }, i) {
    if (i < own) return 1;
    return i === own && into > 0 ? FIRST + (1 - FIRST) * (into / EACH) : 0;
  }
  const toGo = ({ total }, i) => Math.max(0, Math.round(((i + 1) * EACH - total) * 100) / 100);

  // The payouts you haven't watched fly past yet, and the car they unlocked (its number), if they did. seen: payout ids.
  function fresh(payouts, seen) {
    const known = new Set(seen || []), list = payouts.filter((p) => !known.has(p.id));
    const before = standing(payouts.filter((p) => known.has(p.id))).own, now = standing(payouts).own;
    return { list, unlocked: list.length && now > before ? now - 1 : null };
  }

  const Garage = { EACH, CARS, VERSION, standing, fill, toGo, fresh };
  if (typeof module !== "undefined" && module.exports) module.exports = Garage;
  else root.Garage = Garage;
})(typeof window !== "undefined" ? window : globalThis);
