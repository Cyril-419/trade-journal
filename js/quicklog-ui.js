// Quick log: a trade typed as one line. quicklog.js reads it; helpers and the full form come from app.js.
"use strict";

const QUICK_FIELDS = ["symbol", "side", "qty", "entry", "exit", "stop", "target", "fees", "entry_time", "setup"];
let quickTrade = null; // what the line says so far

function openQuickLog(origin) {
  if (stillSaving()) return;
  $("#quickText").value = "";
  $("#quickError").textContent = "";
  readQuickLog();
  FX.openSheet($("#quickModal"), origin);
  $("#quickText").focus();
}

// The accounts the trade will go to: the same ones as last time, like the full form.
function quickAccounts() {
  const active = myAccounts(true), last = new Set(state.settings.lastAccounts || []);
  const list = active.filter((a) => last.has(a.id));
  return list.length ? list : active.length === 1 ? active : [];
}

function readQuickLog() {
  const text = $("#quickText").value, q = quickTrade = QuickLog.parse(text, { symbol: state.settings.lastSymbol, setups: mySetups() });
  // The line is read as futures, so say so before a pair or an option gets logged as one.
  const other = /\b(?:eur|gbp|aud|nzd)[\/ -]?usd\b|\busd[\/ -]?(?:jpy|cad|chf)\b/i.test(text) || /\b(?:calls?|puts?)\b/.test(q.extra);
  if (other) q.missing.push("the full form");
  const box = $("#quickRead"), ready = !q.missing.length;
  $("#quickSave").disabled = !ready;
  if (!text.trim()) {
    return box.replaceChildren(el("p", { class: "muted small" }, "Instrument, long or short, contracts, entry and exit. You can add a stop, a target, a time or a setup too, like "),
      el("p", { class: "muted small" }, "\"es short 1 5920 to 5912 stop 5925 9:35\""));
  }
  if (other) return box.replaceChildren(el("p", { class: "muted small" }, "Quick log only reads futures. For forex and options, use Log trade."));
  const cell = (label, value, cls = "") => el("div", { class: `quick-cell ${label === "Setup" ? "wide" : ""}` }, el("small", {}, label), el("b", { class: cls }, value));
  const cells = [
    cell("Instrument", q.symbol || "–"), cell("Direction", q.side ? capital(q.side) : "–", q.side === "long" ? "pos" : q.side === "short" ? "neg" : ""),
    cell("Contracts", q.qty), cell("Entry", fmtPrice(q.entry)), cell("Exit", fmtPrice(q.exit)),
    q.stop ? cell("Stop", fmtPrice(q.stop)) : null, q.target ? cell("Target", fmtPrice(q.target)) : null,
    q.entry_time ? cell("Time", q.entry_time) : null, q.setup ? cell("Setup", q.setup) : null];
  const accounts = quickAccounts(), notes = [];
  let total = null;
  if (ready) {
    const per = state.settings.feePerContract[q.symbol], fees = q.fees ?? (per === undefined ? 0 : S.round2(per * q.qty));
    const pnl = S.tradePnl(S.normalizeTrade({ ...q, fees, date: today() }));
    total = el("div", { class: "quick-total" }, el("b", { class: pnlClass(pnl) }, signedMoney(pnl)), el("span", { class: "muted small" }, fees ? `after ${money(fees)} fees` : "no fees set"));
    notes.push(accounts.length > 1 ? `Goes on ${accounts.length} accounts, like last time.` : accounts.length ? `Goes on ${accounts[0].name}.` : "Not on an account. Add details to pick one.");
  } else notes.push(`Still needs ${q.missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.`);
  if (q.extra) notes.push(`Not used: "${q.extra}".`);
  box.replaceChildren(...[el("div", { class: "quick-cells" }, ...cells), total, ...notes.map((n) => el("p", { class: "muted small" }, n))].filter(Boolean));
}

const quickFields = () => Object.fromEntries(QUICK_FIELDS.filter((k) => quickTrade[k]).map((k) => [k, quickTrade[k]]));

// The full journal entry, with everything typed so far already in it.
function quickToForm(origin) {
  $("#quickModal").close();
  openForm(null, origin, { quick: quickFields() });
  $("#tradeModal").dataset.dirty = "1";
  saveDraft();
}

// Saves through the full form, out of sight, so a quick trade follows the same checks as any other.
async function saveQuickLog(e) {
  e.preventDefault();
  if (!quickTrade || quickTrade.missing.length) return;
  const btn = $("#quickSave");
  // A trade you had started in the full form stays there for later.
  let kept = null, shot = state.draftShot;
  try { kept = localStorage.getItem(DRAFT_KEY + state.me.id); } catch { /* storage off */ }
  openForm(null, btn, { quick: quickFields(), hidden: true });
  const saved = submitTrade(null, btn);
  $("#quickModal").close();
  if (!saving) FX.openSheet($("#tradeModal")); // something needs a second look: the form says what
  await saved;
  if (!kept || $("#tradeModal").open) return;
  state.draftShot = shot;
  try { localStorage.setItem(DRAFT_KEY + state.me.id, kept); } catch { /* storage full or off */ }
}

function wireQuickLog() {
  const modal = $("#quickModal");
  $("#quickBtn").addEventListener("click", (e) => openQuickLog(e.currentTarget));
  $("#quickText").addEventListener("input", () => { $("#quickError").textContent = ""; readQuickLog(); });
  $("#quickForm").addEventListener("submit", saveQuickLog);
  $("#quickDetails").addEventListener("click", (e) => quickToForm(e.currentTarget));
  modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]") || (e.target === modal && !$("#quickText").value)) modal.close(); });
  document.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "q" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (!state.profile || document.body.classList.contains("at-intro") || $("#app").classList.contains("hidden")) return;
    if (e.target.closest("input, textarea, select, [contenteditable]") || $("dialog[open]")) return;
    e.preventDefault();
    openQuickLog(onPhone() ? $("#plusBtn") : $("#quickBtn"));
  });
}
