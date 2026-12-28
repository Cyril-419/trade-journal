// The payout meters on the Accounts page, and the payout plan in the account form. The rules are in payday.js;
// helpers like el() and state come from app.js.
"use strict";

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
