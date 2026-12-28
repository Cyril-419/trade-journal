// The Accounts page: every prop account, one firm at a time or all together, with its payout or target,
// and adding, closing and deleting. The payout rules are in payday.js; helpers like el() and state come from app.js.
"use strict";

let accountFirm = ""; // the firm picked in the filter, "" for all
const firmOf = (a) => a.firm || "Other";
const KIND_NAMES = { eval: "Eval", funded: "Funded", personal: "Personal" };
const byFirmAndName = (x, y) => firmOf(x).localeCompare(firmOf(y)) || x.name.localeCompare(y.name, undefined, { numeric: true });

function firmLogo(firm, small) {
  const src = Firms.logo(firm);
  return el("span", { class: `firm-logo ${small ? "small" : ""}`, "aria-hidden": "true" }, src ? el("img", { src, alt: "" }) : firm[0].toUpperCase());
}

// Where an account stands, and how far its next payout is (funded accounts whose plan is known).
function accountState(a) {
  const st = acctStatus(a), rules = a.kind === "funded" ? Payday.rulesFor(a) : null;
  return { a, st, rules, pay: rules && Payday.status(a, rules, st, state.trades, state.payouts, S.tradingToday(), accountTz(a)) };
}
function trayAccountsText() {
  const open = myAccounts(true).map(accountState), ready = open.filter(payoutReady).length;
  return open.length ? [plural(open.length, "account"), ready ? `${plural(ready, "payout")} ready` : null].filter(Boolean).join(", ") : "Add your prop accounts";
}
const payoutReady = (c) => c.pay?.state === "ready";

function renderAccounts() {
  const owned = state.accounts.filter((a) => state.viewing === "all" || a.user_id === state.viewing).sort(byFirmAndName);
  const firms = [...new Set(owned.map(firmOf))];
  if (!firms.includes(accountFirm)) accountFirm = "";
  renderFirmPills(owned, firms);
  $("#addAccountBtn").classList.toggle("hidden", !viewingMe());

  const shown = owned.filter((a) => !accountFirm || firmOf(a) === accountFirm);
  const open = shown.filter((a) => a.active !== false).map(accountState), closed = shown.filter((a) => a.active === false);
  const sum = (f) => S.round2(open.reduce((x, c) => x + f(c), 0)), ready = sum((c) => (payoutReady(c) ? c.pay.amount : 0)), profit = sum((c) => c.st.net);
  const total = (label, value, cls = "") => el("div", {}, el("span", {}, label), el("b", { class: cls }, value));
  $("#accountTotals").replaceChildren(...(open.length ? [
    total("Ready to pay out", money(ready), pnlClass(ready)), total("Paid out so far", money(sum((c) => c.st.paidOut))),
    total("Profit", signedMoney(profit), pnlClass(profit)), total("Balance", money(sum((c) => c.st.balance))),
  ] : []));

  $("#accountGrid").classList.toggle("one-firm", Boolean(accountFirm) || firms.length < 2);
  $("#accountGrid").replaceChildren(...(open.length ? open.flatMap((c, i) => [
    i && firmOf(open[i - 1].a) === firmOf(c.a) ? null : el("div", { class: "firm-head" }, firmLogo(firmOf(c.a), true), el("h3", {}, firmOf(c.a))),
    accountCard(c),
  ]).filter(Boolean) : [viewingMe()
    ? el("button", { class: "account-empty glass", type: "button", onclick: (e) => openAccountForm(null, e.currentTarget) },
      el("b", {}, owned.length ? "+ Add an account" : "+ Add your prop accounts"), el("span", { class: "muted small" }, "Track its drawdown, daily limit, target and payouts."))
    : el("p", { class: "muted" }, "No open accounts.")]));
  $("#accountNote").classList.toggle("hidden", !open.some((c) => c.pay));
  $("#closedAccounts").replaceChildren(...(closed.length ? [el("h3", {}, "Closed"), ...closed.map(closedRow)] : []));
}

// The filter stays in place between redraws, so its highlight can slide.
let firmPillsKey = "";
function renderFirmPills(owned, firms) {
  const box = $("#firmPills"), count = (list) => { const n = list.filter((a) => a.active !== false).length; return n ? el("small", {}, String(n)) : null; };
  const key = JSON.stringify(owned.map((a) => [firmOf(a), a.active !== false]));
  const changed = key !== firmPillsKey;
  if (changed) {
    firmPillsKey = key;
    box.replaceChildren(box.querySelector(".pill-glider"),
      el("button", { class: "pill", type: "button", "data-value": "" }, "All", count(owned)),
      ...firms.map((f) => el("button", { class: "pill", type: "button", "data-value": f }, firmLogo(f, true), Firms.short(f), count(owned.filter((a) => firmOf(a) === f)))));
  }
  box.classList.toggle("hidden", firms.length < 2);
  if (changed || ui.firmPills.get() !== accountFirm) ui.firmPills.set(accountFirm, { silent: true, animate: false });
}
function pickFirm(firm) {
  accountFirm = firm;
  renderAccounts();
  $("#firmPills .active")?.scrollIntoView({ inline: "center", block: "nearest", behavior: FX.reduced() ? "auto" : "smooth" });
}

function roomBar(label, room, usedPct) {
  return el("div", { class: "pay-meter" }, el("div", { class: "pay-row" }, el("span", { class: "muted" }, label), el("b", { class: room <= 0 ? "neg" : "" }, money(room))),
    el("div", { class: `pay-bar room ${usedPct > 75 ? "low" : ""}`, "aria-hidden": "true" }, el("i", { style: `width:${Math.max(0, Math.min(100, 100 - usedPct))}%` })));
}

// The one line that matters most right now: a problem first, then the payout or the target.
function accountHeadline({ a, st, pay }) {
  if (st.level === "breached") return [statusText(st), "neg"];
  if (pay?.state === "ready") return [`Payout ready, up to ${money(pay.amount)}`, "pos"];
  if (st.level === "tight") return [st.ddRoom !== null && st.ddRoom < Number(a.max_dd) * 0.25 ? "Close to its drawdown" : "Close to its daily limit", "warn"];
  if (pay?.state === "done" || pay?.opens) return [pay.title, ""];
  if (pay) return [`${pay.more ? pay.title : pay.title.replace(" more", "")} to a payout`, ""];
  if (a.kind === "eval" && st.target !== null) return st.net >= st.target ? ["Target reached", "pos"] : [`${money(S.round2(st.target - st.net))} to pass`, ""];
  return null;
}

function accountCard(c) {
  const { a, st, pay } = c, own = mine(a), line = accountHeadline(c), ready = payoutReady(c);
  const askPlan = a.kind === "funded" && !c.rules && own, plans = askPlan ? Payday.plansFor(a) : [];
  const target = a.kind === "eval" && st.target !== null;
  return el("article", { class: "account-card glass" },
    el("div", { class: "account-head" }, firmLogo(firmOf(a)),
      el("div", {}, el("b", { class: "acc-name" }, a.name),
        el("small", { class: "muted" }, el("span", { class: "firm-word" }, `${Firms.short(firmOf(a))} · `), [KIND_NAMES[a.kind], state.viewing === "all" ? nameOf(a.user_id) : null].filter(Boolean).join(" · "))),
      own ? dotsButton(a) : null),
    el("div", { class: "acc-bal" }, money(st.balance), el("small", { class: pnlClass(st.net) }, signedMoney(st.net))),
    line ? el("p", { class: `account-line ${line[1]}` }, line[0]) : null,
    pay?.note && !st.blownOn && (ready ? c.rules.buffer : st.level === "ok") ? el("p", { class: "muted small" }, ready ? `${money(c.rules.buffer)} stays in the account.` : pay.note) : null,
    ...(askPlan ? [
      el("p", { class: "account-line" }, plans.length ? "Which payout plan is this?" : "Add its payout rules"),
      el("div", { class: "account-plans" }, ...plans.map((p) => el("button", { class: "btn small", type: "button", onclick: (e) => savePayoutPlan(a, { plan: p.id }, e.currentTarget) }, p.name)),
        el("button", { class: "btn small", type: "button", onclick: (e) => openPayoutRules(a, e.currentTarget) }, plans.length ? "Other" : "Add rules")),
    ] : []),
    target ? payMeter({ kind: "money", label: "Target", have: Math.max(0, st.net), need: st.target, pct: Math.max(0, Math.min(100, st.targetPct)) }) : null,
    // Once a payout is ready every rule is met, so the days say enough.
    ...(pay?.meters || []).filter((m) => !ready || m.kind === "days").map(payMeter),
    st.ddRoom === null ? null : roomBar("Drawdown room", st.ddRoom, st.ddUsedPct),
    st.dailyRoom === null ? null : roomBar("Left today", st.dailyRoom, st.dailyUsedPct),
    el("div", { class: "account-foot" },
      ready && own ? el("button", { class: "btn small primary", type: "button", onclick: (e) => openPayout(null, e.currentTarget, a.id) }, "Log the payout") : null,
      a.kind === "eval" && own ? el("button", { class: "btn small", type: "button", onclick: () => { saveOdds({ pick: a.id }); showPage("odds"); } }, "Pass odds") : null,
      el("button", { class: "btn small", type: "button", onclick: () => openAccountTrades(a.id) }, "See trades")));
}

function closedRow(a) {
  const st = acctStatus(a), n = state.trades.filter((t) => t.account_id === a.id).length;
  return el("div", { class: "closed-row glass" }, firmLogo(firmOf(a)),
    el("div", {}, el("b", { class: "acc-name" }, a.name),
      el("small", { class: "muted" }, [st.blownOn ? statusText(st) : null, plural(n, "trade"), st.paidOut ? `${money(st.paidOut)} paid out` : null].filter(Boolean).join(" · "))),
    el("b", { class: `closed-net ${pnlClass(st.net)}` }, signedMoney(st.net)),
    mine(a) ? el("button", { class: "btn small reopen", type: "button", onclick: (e) => setAccountOpen(a, true, e.currentTarget) }, "Reopen") : null,
    mine(a) ? dotsButton(a) : null);
}

// The Journal, showing only this account's trades ("none" for trades that aren't on one).
function openAccountTrades(id) {
  showJournalView("list");
  ui.journalViews.set("list", { silent: true });
  state.kind = "all";
  showPage("journal"); // fills the account filter
  renderKindSwitches();
  JOURNAL_FILTERS.forEach((x) => { $(x).value = ""; });
  $("#accountFilter").value = id;
  renderJournal();
}

// ---------------------------------------------------------------- the ••• on a card
const dotsButton = (a) => el("button", { class: "account-dots", type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": `More for ${a.name}`, onclick: (e) => openAccountMenu(a, e.currentTarget) }, icon("more"));
function openAccountMenu(a, trigger) {
  const item = (label, run) => el("button", { role: "menuitem", type: "button", onclick: () => { FX.closeMenu(); run(); } }, label);
  $("#accountMenu").replaceChildren(...[
    item("Edit", () => openAccountForm(a, trigger)),
    a.kind !== "eval" && a.active !== false ? item("Log a payout", () => openPayout(null, trigger, a.id)) : null,
    a.active === false ? item("Reopen", () => setAccountOpen(a, true, trigger)) : null,
    item("Remove", () => openRemove(a, trigger)),
  ].filter(Boolean));
  FX.menu($("#accountMenu"), trigger);
}

async function setAccountOpen(a, active, btn) {
  btn.disabled = true;
  try {
    const saved = await Store.saveAccount({ ...a, active });
    state.accounts = state.accounts.map((x) => (x.id === saved.id ? saved : x));
    renderAll();
    toast(active ? `${a.name} is open again.` : `Closed ${a.name}.`, "ok");
    return true;
  } catch (err) { toast("Couldn't save: " + err.message, "bad"); return false; } finally { btn.disabled = false; }
}

// ---------------------------------------------------------------- removing: close it, or delete it for good
let removing = null;
function openRemove(a, origin) {
  removing = a;
  $("#removeTitle").textContent = `Remove ${a.name}?`;
  $("#closeAccount").classList.toggle("hidden", a.active === false);
  FX.openSheet($("#removeModal"), origin);
}

async function deleteAccount(a) {
  try {
    await Store.deleteAccount(a);
    state.accounts = state.accounts.filter((x) => x.id !== a.id);
    [...state.trades, ...state.payouts].forEach((x) => { if (x.account_id === a.id) x.account_id = null; });
    renderAll();
    toast("Account deleted. Its trades and payouts are kept, with no account.");
    return true;
  } catch (err) { toast("Couldn't delete: " + err.message, "bad"); return false; }
}

function wireAccounts() {
  ui.firmPills = FX.pills($("#firmPills"), pickFirm);
  $("#addAccountBtn").addEventListener("click", (e) => openAccountForm(null, e.currentTarget));
  const sheet = $("#removeModal");
  sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); });
  $("#closeAccount").addEventListener("click", async (e) => { if (await setAccountOpen(removing, false, e.currentTarget)) sheet.close(); });
  FX.hold($("#removeForGood"), async () => { if (await deleteAccount(removing)) sheet.close(); });
}
