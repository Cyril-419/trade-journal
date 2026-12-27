// The Playbook page and its sheet. The rules are in playbook.js; helpers like el() and state come from app.js.
"use strict";

const book = { open: "", editing: null, playing: null }; // open: the setup on screen, playing: { id, at }

// Always your own, whoever is picked in the top bar: nobody else's pages are ever loaded.
function renderPlaybook() {
  const ready = Boolean(state.playbook);
  $("#playbookOff").classList.toggle("hidden", ready);
  $("#playbookBody").classList.toggle("hidden", !ready);
  if (!ready) return;
  const list = Playbook.list(state.playbook, S.collapseCopies(state.trades.filter(isMine)));
  const one = list.find((x) => x.key === book.open) || list[0];
  book.open = one?.key || "";
  $("#bookList").replaceChildren(
    ...list.map((x) => el("button", { type: "button", class: `book-item ${x === one ? "on" : ""}`, "aria-pressed": String(x === one),
      onclick: () => { if (x.key === book.open) return; book.open = x.key; stopPlaybookVideo(); renderPlaybook(); } },
      el("span", {}, x.name), x.trades.length ? el("b", { class: pnlClass(x.net) }, signedMoney(x.net)) : el("small", { class: "muted" }, "No trades"))),
    el("button", { type: "button", class: "book-item book-new", onclick: (e) => openPlay(null, "", e.currentTarget) }, "+ New setup"));
  $("#bookList .on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  renderBookPage(one);
}

function renderBookPage(one) {
  const box = $("#bookPage");
  if (!one) {
    return box.replaceChildren(el("h2", {}, "Your setups live here"),
      el("p", { class: "muted" }, "Write down what a setup looks like, your rules for it and when to skip it. Its results fill in from your trades."),
      el("div", { class: "plan-actions" }, el("button", { class: "btn primary", type: "button", onclick: (e) => openPlay(null, "", e.currentTarget) }, "Add your first setup")));
  }
  const { page, trades, name } = one, s = S.summary(trades), id = page && Playbook.videoId(page.video);
  const rules = Playbook.lines(page?.rules), avoid = Playbook.lines(page?.avoid);
  const stat = (label, value, cls = "") => el("div", { class: "quick-cell" }, el("small", {}, label), el("b", { class: cls }, value));
  const rule = (l) => el("li", {}, l.at !== null && id ? el("button", { type: "button", class: "book-time", "aria-label": `Play the video from ${l.time}`, onclick: () => playBook(id, l.at) }, l.time) : l.time ? el("span", { class: "muted" }, l.time) : null, el("span", {}, l.text));
  const edit = (label, cls = "") => el("button", { class: `btn ${cls}`, type: "button", onclick: (e) => openPlay(page, name, e.currentTarget) }, label);
  // Drawing the page again (a trade was saved) must not restart a video you're watching.
  const player = book.playing?.id === id && $("#bookVideo iframe") ? $("#bookVideo") : id ? bookVideo(id) : null;
  box.replaceChildren(...[
    el("div", { class: "book-head" }, el("div", {}, el("h2", {}, name), page?.about ? el("p", { class: "muted" }, page.about) : null), page ? edit("Edit", "small") : null),
    trades.length ? el("div", { class: "quick-cells book-stats" },
      stat("P&L", signedMoney(s.netPnl), pnlClass(s.netPnl)), stat("Win rate", s.wins + s.losses ? `${Math.round(s.winRate)}%` : "–"),
      stat("Average", fmtR(s.avgR), pnlClass(s.avgR)), stat("Trades", String(trades.length))) : el("p", { class: "muted small" }, `No trades yet. Put "${name}" in the Setup box when you log one.`),
    page ? el("div", { class: `book-body ${player ? "" : "no-video"}` }, player,
      el("div", { class: "book-rules" },
        rules.length ? el("h3", {}, "Rules") : null, rules.length ? el("ol", {}, ...rules.map(rule)) : null,
        avoid.length ? el("h3", {}, "Skip it when") : null, avoid.length ? el("ul", {}, ...avoid.map(rule)) : null,
        !rules.length && !avoid.length ? el("p", { class: "muted small" }, "No rules yet. Tap Edit to write them.") : null))
      : el("div", { class: "book-start" }, el("p", {}, "You trade this one, but it has no page yet."), edit("Write its rules", "primary")),
    trades.length ? el("button", { class: "link-btn small", type: "button", onclick: (e) => openTradeList(name, trades, [], e.currentTarget) }, `See ${trades.length === 1 ? "the trade" : `all ${trades.length} trades`}`) : null,
  ].filter(Boolean));
}

// ---------------------------------------------------------------- the video
// Only YouTube's still picture loads with the page. The player itself loads when you press play.
function bookVideo(id) {
  return el("div", { id: "bookVideo", class: "book-video" },
    el("button", { type: "button", "aria-label": "Play the video", onclick: () => playBook(id, 0) },
      el("img", { src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, alt: "", decoding: "async", loading: "lazy", onerror: (e) => e.target.remove() }), el("span", {}, icon("play"))));
}
function playBook(id, at) {
  book.playing = { id, at };
  $("#bookVideo").replaceChildren(el("iframe", {
    src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&start=${at}`, title: "Setup video",
    // YouTube refuses to play without knowing which site is asking; the rest of the journal sends nothing.
    referrerpolicy: "strict-origin-when-cross-origin", allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowfullscreen: true }));
  if (onPhone()) $("#bookVideo").scrollIntoView({ block: "center", behavior: FX.reduced() ? "auto" : "smooth" });
}
function stopPlaybookVideo() {
  if (!book.playing) return;
  book.playing = null;
  $("#bookVideo")?.remove();
}

// ---------------------------------------------------------------- the sheet
const playForm = () => $("#playForm").elements;
const PLAY_FIELDS = ["name", "about", "video", "rules", "avoid"];

// Opens a saved page, or starts one. `name` is set when it's for a setup you already trade.
function openPlay(page, name, origin) {
  if (stillSaving()) return;
  book.editing = page;
  const f = playForm(), v = page || { name };
  for (const k of PLAY_FIELDS) f[k].value = v[k] || "";
  // The name is what ties a page to its trades, so it can't drift once it has some.
  const fixed = Boolean(name) && state.trades.some((t) => isMine(t) && Playbook.keyOf(t.setup) === Playbook.keyOf(name));
  $("#playNameWrap").classList.toggle("hidden", fixed);
  $("#playNameNote").classList.toggle("hidden", fixed);
  $("#playTitle").textContent = name || "New setup";
  $("#playError").textContent = "";
  $("#playDelete").classList.toggle("hidden", !page);
  $("#playModal").dataset.dirty = "";
  FX.openSheet($("#playModal"), origin);
  $("#playModal").scrollTop = 0;
}

async function submitPlay(e) {
  e.preventDefault();
  const f = playForm(), btn = $("#playSave");
  const page = Playbook.normalize({ ...book.editing, ...Object.fromEntries(PLAY_FIELDS.map((k) => [k, f[k].value])) });
  const problem = Playbook.problem(page, state.playbook);
  if (problem) { $("#playError").textContent = problem; return FX.pulse(btn, "bad"); }
  const done = leaveForm($("#playModal"), btn);
  try {
    const saved = Playbook.normalize(await Store.savePlaybook(page));
    state.playbook = [...state.playbook.filter((p) => p.id !== saved.id), saved];
    book.open = Playbook.keyOf(saved.name);
    renderAll();
    done();
    toast(`${saved.name} saved.`, "ok");
  } catch (err) {
    done(true);
    $("#playError").textContent = "Couldn't save: " + err.message;
  }
}

async function deletePlay() {
  const { id } = book.editing;
  try {
    await Store.deletePlaybook(id);
    state.playbook = state.playbook.filter((p) => p.id !== id);
    stopPlaybookVideo();
    setTimeout(() => $("#playModal").close(), 350);
    renderAll();
    toast("Deleted. Its trades are kept.");
  } catch (err) { $("#playError").textContent = "Couldn't delete: " + err.message; }
}

function wirePlaybook() {
  const modal = $("#playModal"), form = $("#playForm");
  form.addEventListener("submit", submitPlay);
  form.addEventListener("input", () => { modal.dataset.dirty = "1"; $("#playError").textContent = ""; });
  FX.hold($("#playDelete"), deletePlay);
  modal.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) return modal.close();
    if (e.target !== modal) return;
    if (modal.dataset.dirty) FX.pulse($("#playSave"), "bad"); else modal.close();
  });
}
