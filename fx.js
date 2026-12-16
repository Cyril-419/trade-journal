// Interaction effects: pill glide, hold to confirm, pulse to confirm,
// origin-aware menus and sheets, velocity tilt. No dependencies.
"use strict";

(function () {
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

  // ---------------------------------------------------------------- tap pill glide
  // A segmented control whose highlight slides (with a little stretch) to the tapped pill.
  function pills(group, onChange) {
    const glider = group.querySelector(".pill-glider");
    const items = () => [...group.querySelectorAll(".pill")];
    const vertical = group.classList.contains("vertical");
    let current = items().find((p) => p.classList.contains("active")) || null;

    function place(target, animate = true) {
      if (!glider) return;
      if (!target || target.offsetParent === null) { glider.style.opacity = target ? glider.style.opacity : "0"; return; }
      glider.style.transition = animate && !reduced() ? "" : "none";
      glider.style.opacity = "1";
      glider.style.width = target.offsetWidth + "px";
      glider.style.height = target.offsetHeight + "px";
      glider.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
      if (animate && !reduced()) {
        glider.classList.remove("stretch");
        void glider.offsetWidth;
        glider.classList.add(vertical ? "stretch-v" : "stretch");
        setTimeout(() => glider.classList.remove("stretch", "stretch-v"), 360);
      }
    }

    function set(value, { silent = false, animate = true } = {}) {
      const target = items().find((p) => (p.dataset.value ?? p.dataset.period ?? p.dataset.page) === value) || null;
      items().forEach((p) => { p.classList.toggle("active", p === target); p.setAttribute("aria-selected", String(p === target)); });
      current = target;
      place(target, animate);
      if (!silent && onChange && target) onChange(value);
    }

    group.addEventListener("click", (e) => {
      const p = e.target.closest(".pill");
      if (!p || !group.contains(p)) return;
      set(p.dataset.value ?? p.dataset.period ?? p.dataset.page);
    });
    new ResizeObserver(() => place(current, false)).observe(group);
    requestAnimationFrame(() => place(current, false));

    return { set, get: () => current && (current.dataset.value ?? current.dataset.period ?? current.dataset.page), refresh: () => place(current, false) };
  }

  // ---------------------------------------------------------------- pulse to confirm
  function pulse(el, kind = "ok") {
    if (!el) return;
    el.classList.remove("pulse-ok", "pulse-bad");
    void el.offsetWidth; // restart the animation
    el.classList.add(kind === "ok" ? "pulse-ok" : "pulse-bad");
    setTimeout(() => el.classList.remove("pulse-ok", "pulse-bad"), 700);
    if (navigator.vibrate && kind !== "ok") navigator.vibrate(30);
  }

  // ---------------------------------------------------------------- hold to confirm
  // The button fills while held. Let go early and it drains back. Works with mouse, touch,
  // and keyboard (hold Space or Enter). Ends with a pulse.
  function hold(btn, onConfirm) {
    const ms = Number(btn.dataset.hold) || 900;
    let start = 0, raf = 0, progress = 0, holding = false, done = false;

    const paint = () => btn.style.setProperty("--p", progress.toFixed(3));
    function tick(now) {
      if (holding) {
        progress = Math.min(1, (now - start) / ms);
        paint();
        if (progress >= 1) {
          holding = false; done = true;
          btn.classList.remove("holding");
          pulse(btn, "ok");
          if (navigator.vibrate) navigator.vibrate(20);
          setTimeout(() => { progress = 0; paint(); done = false; }, 450);
          onConfirm();
          return;
        }
      } else {
        progress = Math.max(0, progress - 0.06);
        paint();
        if (progress <= 0) return;
      }
      raf = requestAnimationFrame(tick);
    }
    function down(e) {
      if (done || (e.button !== undefined && e.button !== 0)) return;
      holding = true;
      start = performance.now() - progress * ms;
      btn.classList.add("holding");
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    function up() {
      if (!holding) return;
      holding = false;
      btn.classList.remove("holding");
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    btn.addEventListener("pointerdown", (e) => { btn.setPointerCapture?.(e.pointerId); down(e); });
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); down(e); } });
    btn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") up(); });
    btn.addEventListener("click", (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- origin-aware menu
  // The menu grows out of the button that opened it, whichever side of the screen it's on.
  let openMenuEl = null;
  function menu(menuEl, trigger) {
    if (openMenuEl === menuEl) return closeMenu();
    closeMenu();
    const r = trigger.getBoundingClientRect();
    menuEl.classList.remove("hidden");
    const mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
    const vw = innerWidth, vh = innerHeight;
    let left = r.left;
    if (left + mw > vw - 8) left = Math.max(8, r.right - mw);
    let top = r.bottom + 8;
    if (top + mh > vh - 8) top = Math.max(8, r.top - mh - 8);
    menuEl.style.left = left + "px";
    menuEl.style.top = top + "px";
    const ox = r.left + r.width / 2 - left;
    const oy = top > r.top ? -4 : mh + 4;
    menuEl.style.transformOrigin = `${ox}px ${oy}px`;
    menuEl.classList.remove("menu-in");
    void menuEl.offsetWidth;
    menuEl.classList.add("menu-in");
    trigger.setAttribute("aria-expanded", "true");
    openMenuEl = menuEl;
    openMenuEl._trigger = trigger;
    menuEl.querySelector("button")?.focus({ preventScroll: true });
  }
  function closeMenu() {
    if (!openMenuEl) return;
    openMenuEl.classList.add("hidden");
    openMenuEl._trigger?.setAttribute("aria-expanded", "false");
    openMenuEl = null;
  }
  document.addEventListener("pointerdown", (e) => {
    if (openMenuEl && !openMenuEl.contains(e.target) && !openMenuEl._trigger.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  // ---------------------------------------------------------------- origin-aware sheets
  function openSheet(dialog, origin) {
    const box = origin?.getBoundingClientRect?.();
    if (box && !reduced()) {
      dialog.style.setProperty("--ox", `${box.left + box.width / 2 - innerWidth / 2}px`);
      dialog.style.setProperty("--oy", `${box.top + box.height / 2 - innerHeight / 2}px`);
    } else {
      dialog.style.setProperty("--ox", "0px");
      dialog.style.setProperty("--oy", "40px");
    }
    dialog.classList.remove("sheet-in");
    dialog.showModal();
    void dialog.offsetWidth;
    dialog.classList.add("sheet-in");
  }

  // ---------------------------------------------------------------- velocity tilt
  // Tilts with how fast the pointer is moving across the card, then springs back.
  function tilt(el, max = 10) {
    if (reduced() || !finePointer()) return;
    let rx = 0, ry = 0, vx = 0, vy = 0, lastX = 0, lastY = 0, lastT = 0, raf = 0, inside = false;
    function step() {
      // Spring toward 0, pushed by pointer velocity.
      const k = 0.12, damp = 0.78;
      vx = (vx + (0 - rx) * k) * damp;
      vy = (vy + (0 - ry) * k) * damp;
      rx += vx; ry += vy;
      el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      if (Math.abs(rx) + Math.abs(ry) + Math.abs(vx) + Math.abs(vy) > 0.02 || inside) raf = requestAnimationFrame(step);
      else { el.style.transform = ""; raf = 0; }
    }
    el.addEventListener("pointerenter", (e) => { inside = true; lastX = e.clientX; lastY = e.clientY; lastT = performance.now(); if (!raf) raf = requestAnimationFrame(step); });
    el.addEventListener("pointerleave", () => { inside = false; });
    el.addEventListener("pointermove", (e) => {
      const now = performance.now();
      const dt = Math.max(8, now - lastT);
      const speedX = (e.clientX - lastX) / dt; // px per ms
      const speedY = (e.clientY - lastY) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      vy += Math.max(-max, Math.min(max, speedX * 4)) * 0.25;
      vx += Math.max(-max, Math.min(max, -speedY * 4)) * 0.25;
      ry = Math.max(-max, Math.min(max, ry));
      rx = Math.max(-max, Math.min(max, rx));
      if (!raf) raf = requestAnimationFrame(step);
    });
  }

  window.FX = { pills, pulse, hold, menu, closeMenu, openSheet, tilt, reduced };
})();
