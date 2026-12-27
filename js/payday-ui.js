// The payout tracker on Home, and the payout plan in the account form. The rules are in payday.js;
// helpers like el() and state come from app.js.
"use strict";

const PAY_CARDS = 6; // more than this and the rest wait behind a button
let payShowAll = false;

function renderPayTracker() {
  const box = $("#payTracker");
  const everyone = state.viewing === "all", tz = (a) => accountTz(a);
  const list = state.accounts.filter((a) => a.kind === "funded" && a.active !== false && (everyone || a.user_id === state.viewing));
  const cards = list.map((a) => {
    const rules = Payday.rulesFor(a);
    return { a, rules, st: rules && Payday.status(a, rules, acctStatus(a), state.trades, state.payouts, S.tradingToday(), tz(a)) };
  }).filter((c) => c.rules || mine(c.a)); // only you can say which plan your account is on
  if (!cards.length) return box.replaceChildren();
  const rank = (c) => (!c.st ? 1 : c.st.state === "ready" ? 0 : c.st.state === "close" ? 2 : 3);
  const left = (c) => (c.st ? Math.max(c.st.winLeft || 0, c.st.tradeLeft || 0) * 1e6 + (c.st.more || 0) : 0);
  cards.sort((x, y) => rank(x) - rank(y) || left(x) - left(y) || x.a.name.localeCompare(y.a.name, undefined, { numeric: true }));
  const shown = payShowAll ? cards : cards.slice(0, PAY_CARDS);
  const ready = cards.filter((c) => c.st?.state === "ready").length;
  box.replaceChildren(...[
    el("div", { class: "pay-head" }, el("h3", {}, "Payouts"), el("span", { class: "muted small" }, ready ? `${ready} ready` : "")),
    el("div", { class: "pay-grid" }, ...shown.map(payCard)),
    cards.length > shown.length ? el("button", { class: "btn small", type: "button", onclick: () => { payShowAll = true; renderPayTracker(); } }, `Show all ${cards.length}`) : null,
    el("p", { class: "muted small" }, "From closed trades and each firm's published rules (Dec 2026). Check your dashboard before you ask."),
  ].filter(Boolean));
}

function payCard({ a, rules, st }) {
  const own = mine(a);
  const head = el("div", { class: "pay-name" }, el("b", {}, a.name), el("span", { class: "muted small" }, everyoneLabel(a, rules)));
  if (!st) {
    const options = Payday.plansFor(a);
    return el("div", { class: "pay-card glass" }, head,
      el("div", { class: "pay-title" }, options.length ? "Which plan is this?" : "Add its payout rules"),
      el("p", { class: "muted small" }, options.length ? "Its payout rules depend on it." : "Then this shows how far the next payout is."),
      el("div", { class: "pay-foot" },
        ...options.map((p) => el("button", { class: "btn small", type: "button", onclick: (e) => savePayoutPlan(a, { plan: p.id }, e.currentTarget) }, p.name)),
        el("button", { class: "btn small", type: "button", onclick: (e) => openPayoutRules(a, e.currentTarget) }, options.length ? "Other" : "Add rules")));
  }
  return el("div", { class: `pay-card glass ${st.state}` }, head,
    el("div", { class: "pay-title" }, st.title),
    el("p", { class: "muted small" }, st.note),
    ...st.meters.map(payMeter),
    own ? el("div", { class: "pay-foot" },
      st.state === "ready" ? el("button", { class: "btn small primary", type: "button", onclick: (e) => openPayout(null, e.currentTarget, a.id) }, "Log the payout") : null,
      el("button", { class: "link-btn small", type: "button", onclick: (e) => openPayoutRules(a, e.currentTarget) }, "Change plan")) : null);
}
const everyoneLabel = (a, rules) => [state.viewing === "all" ? nameOf(a.user_id) : null, rules?.name].filter(Boolean).join(" · ");

function payMeter(m) {
  const row = (value) => el("div", { class: "pay-row" }, el("span", { class: "muted" }, m.label), el("b", {}, value));
  if (m.kind === "days") {
    return el("div", { class: "pay-meter" }, row(`${m.have} of ${m.need}`),
      m.need <= 15 ? el("div", { class: "pay-days", "aria-hidden": "true" }, ...Array.from({ length: m.need }, (_, i) => el("i", { class: i < m.have ? "on" : "" })))
        : el("div", { class: "pay-bar", "aria-hidden": "true" }, el("i", { style: `width:${(m.have / m.need) * 100}%` })));
  }
  if (m.kind === "limit") {
    return el("div", { class: "pay-meter" }, row(m.none ? "–" : `${m.pct}%`),
      el("div", { class: `pay-bar ${m.pct > m.limit ? "over" : ""}`, "aria-hidden": "true" }, el("i", { style: `width:${m.pct}%` }), el("em", { style: `left:${m.limit}%` })));
  }
  return el("div", { class: "pay-meter" }, row(`${money(m.have)} of ${money(m.need)}`), el("div", { class: "pay-bar", "aria-hidden": "true" }, el("i", { style: `width:${m.pct}%` })));
}

async function savePayoutPlan(a, payout_rules, btn) {
  btn.disabled = true;
  try {
    const saved = await Store.saveAccount({ ...a, payout_rules });
    state.accounts = state.accounts.map((x) => (x.id === saved.id ? saved : x));
    renderAll();
  } catch (e) { btn.disabled = false; toast("Couldn't save: " + e.message, "bad"); }
}

// ---------------------------------------------------------------- in the account form
const accountFields = () => $("#accountForm").elements;
// The form's limits as an account, to work out which plans fit.
function formAccount() {
  const f = accountFields(), n = (k) => Number(f[k].value) || null;
  return { firm: f.firm.value.trim(), kind: f.kind.value, size: n("size"), max_dd: n("max_dd"), daily_loss: n("daily_loss"), profit_target: n("profit_target"), dd_type: f.dd_type.value };
}
function fillPayoutPlan(rules) {
  const f = accountFields(), own = Payday.normalizeRules(rules);
  for (const k of Payday.CUSTOM) f[`pr_${k}`].value = own?.[k] ?? "";
  drawPayoutPlan(own?.plan || "");
}
function drawPayoutPlan(picked = accountFields().payout_plan.value) {
  const f = accountFields(), options = Payday.plansFor(formAccount());
  const saved = Payday.PLANS.find((p) => p.id === picked);
  if (saved && !options.includes(saved)) picked = ""; // the firm or the size changed
  f.payout_plan.replaceChildren(
    el("option", { value: "" }, options.length === 1 ? `${options[0].name} (picked from its limits)` : "Not set"),
    ...options.map((p) => el("option", { value: p.id }, p.name)), el("option", { value: "custom" }, "My own rules"));
  f.payout_plan.value = picked;
  $("#payoutPlan").classList.toggle("hidden", f.kind.value !== "funded");
  $("#payoutCustom").classList.toggle("hidden", picked !== "custom");
}
function formPayoutRules() {
  const f = accountFields();
  if (f.kind.value !== "funded" || !f.payout_plan.value) return null;
  return Payday.normalizeRules({ plan: f.payout_plan.value, ...Object.fromEntries(Payday.CUSTOM.map((k) => [k, f[`pr_${k}`].value])) });
}
function openPayoutRules(a, origin) {
  openAccountForm(a, origin);
  if (!$("#accountModal").open) return;
  if (!Payday.plansFor(a).length && !a.payout_rules) drawPayoutPlan("custom");
  $("#payoutPlan").scrollIntoView({ block: "center" });
}

function wirePayday() {
  $("#accountForm").addEventListener("input", (e) => { if (!e.target.name?.startsWith("pr_")) drawPayoutPlan(); });
  $("#presetSelect").addEventListener("change", () => setTimeout(() => drawPayoutPlan(""))); // after the preset has filled the form
}
