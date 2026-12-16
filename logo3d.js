// The gold glass WDT logo on the start screen: a stack of layers that reads as a solid
// slab of glass. Drag to tilt it side to side (no full spins); it springs back and
// sways slowly when left alone. Runs only while the start
// screen is showing, and only moves one transform per frame (cheap on phones).
(function () {
  const el = document.getElementById("logo3d");
  if (!el) return;
  const obj = el.querySelector(".logo3d-obj");
  const grad = document.getElementById("gold-3d");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MAX_Y = 38, MAX_X = 14;
  const clampY = (v) => Math.max(-MAX_Y, Math.min(MAX_Y, v)), clampX = (v) => Math.max(-MAX_X, Math.min(MAX_X, v));
  let ry = -14, rx = 6;
  let dragging = false, lastX = 0, lastY = 0, idleSince = 0, raf = 0, running = false;

  function paint() {
    obj.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    // Move the shine across the face as it turns, so it catches the light.
    const shift = (ry / MAX_Y) * 55;
    grad?.setAttribute("x1", String(-10 + shift)); grad?.setAttribute("x2", String(110 + shift));
  }

  function tick(t) {
    if (!running) return;
    if (!dragging) {
      // Ease back toward a gentle sway around the front view.
      const still = reduced() || t - idleSince < 900;
      const ty = still ? 0 : Math.sin(t / 1700) * 16, tx = still ? 4 : 5 + Math.sin(t / 2300) * 4;
      ry += (ty - ry) * 0.06; rx += (tx - rx) * 0.06;
    }
    paint();
    raf = requestAnimationFrame(tick);
  }

  el.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    el.setPointerCapture(e.pointerId); el.classList.add("grab");
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    ry = clampY(ry + (e.clientX - lastX) * 0.35); rx = clampX(rx - (e.clientY - lastY) * 0.2);
    lastX = e.clientX; lastY = e.clientY;
  });
  const end = (e) => { if (!dragging) return; dragging = false; idleSince = e.timeStamp; el.classList.remove("grab"); };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") ry = clampY(ry - 12); else if (e.key === "ArrowRight") ry = clampY(ry + 12); else return;
    idleSince = e.timeStamp;
    e.preventDefault();
  });
  el.tabIndex = 0;

  window.Logo3D = {
    start() { if (running) return; running = true; idleSince = performance.now(); raf = requestAnimationFrame(tick); },
    stop() { running = false; cancelAnimationFrame(raf); },
  };
  paint();
})();
