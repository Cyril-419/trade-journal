// The gold WDT logo on the start screen: a stack of layers that reads as a solid,
// drag to spin it, and it sways slowly when left alone. Runs only while the start
// screen is showing, and only moves one transform per frame (cheap on phones).
(function () {
  const el = document.getElementById("logo3d");
  if (!el) return;
  const obj = el.querySelector(".logo3d-obj");
  const grad = document.getElementById("gold-3d");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  let ry = -18, rx = 8, vy = 0, vx = 0;
  let dragging = false, lastX = 0, lastY = 0, lastT = 0, idleSince = 0, raf = 0, running = false;

  function paint() {
    obj.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    // Move the shine across the face as it turns, so it catches the light.
    const a = ((ry % 360) + 360) % 360, shift = Math.sin((a * Math.PI) / 180) * 60;
    grad?.setAttribute("x1", String(-10 + shift)); grad?.setAttribute("x2", String(110 + shift));
    // Seen from behind, the face is the mirror image: flip which side looks solid.
    el.classList.toggle("back", a > 90 && a < 270);
  }

  function tick(t) {
    if (!running) return;
    if (!dragging) {
      if (Math.abs(vy) > 0.02 || Math.abs(vx) > 0.02) {
        ry += vy; rx = Math.max(-35, Math.min(35, rx + vx));
        vy *= 0.95; vx *= 0.92; idleSince = t;
      } else if (!reduced() && t - idleSince > 1200) {
        // Gentle sway back toward a three-quarter view.
        const target = -18 + Math.sin(t / 1600) * 22;
        ry += ((Math.round((ry - target) / 360) * 360 + target) - ry) * 0.03;
        rx += (8 + Math.sin(t / 2100) * 5 - rx) * 0.03;
      }
    }
    paint();
    raf = requestAnimationFrame(tick);
  }

  el.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp; vx = vy = 0;
    el.setPointerCapture(e.pointerId); el.classList.add("grab");
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY, dt = Math.max(1, e.timeStamp - lastT);
    ry += dx * 0.6; rx = Math.max(-35, Math.min(35, rx - dy * 0.4));
    vy = (dx * 0.6 * 16) / dt; vx = (-dy * 0.4 * 16) / dt;
    lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp;
  });
  const end = (e) => { if (!dragging) return; dragging = false; idleSince = e.timeStamp; el.classList.remove("grab"); };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") vy -= 4; else if (e.key === "ArrowRight") vy += 4; else return;
    e.preventDefault();
  });
  el.tabIndex = 0;

  window.Logo3D = {
    start() { if (running) return; running = true; idleSince = performance.now(); raf = requestAnimationFrame(tick); },
    stop() { running = false; cancelAnimationFrame(raf); },
  };
  paint();
})();
