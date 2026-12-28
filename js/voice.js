// The butler: a short line for the start screen and each page. Keep every line about trading or the journal.
// {n} is the trader's name. No DOM in here.
"use strict";

(function (root) {
  const LINES = {
    morning: ["Good morning, {n}. The market has been expecting you.", "Good morning, {n}. What's the plan?", "Good morning, {n}. Yesterday is closed. Today isn't."],
    afternoon: ["Good afternoon, {n}. Only the good setups.", "Welcome back, {n}. Your book is open.", "Good afternoon, {n}. Patience pays better."],
    evening: ["Good evening, {n}. Shall we review the day?", "Welcome back, {n}. Your book is open.", "Good evening, {n}. Anything to confess?"],
    night: ["Late again, {n}. Make sure it's a setup, not boredom.", "Still up, {n}? The chart will be there tomorrow.", "Quiet hours, {n}. Trade like it."],
    up: ["Well played, {n}. I shall tell no one.", "In the green, {n}. Now protect it.", "Good work, {n}. Know when to stop."],
    down: ["A scratch, {n}. We've survived worse.", "Not our day, {n}. Write down why.", "A loss, {n}. Not a habit."],
    journal: ["Every move you've made, {n}. Filed and dated.", "The records, {n}. They do not flatter.", "Your case files, {n}."],
    notebook: ["Put it in writing, {n}.", "The plan first, {n}. Then the trades.", "You've paid for these lessons, {n}. Keep them."],
    playbook: ["Know your setups, {n}.", "Your plays, {n}. The ones that pay come first.", "If it isn't in here, {n}, it isn't a setup."],
    crew: ["Know the room, {n}.", "The table, {n}. See where you stand."],
    analytics: ["The numbers have been talking, {n}.", "Your habits, {n}. Some of them are even good.", "I found a pattern, {n}. It's you."],
    accounts: ["Every account, {n}. One garage.", "Their money, {n}. Your rules.", "Keep them all alive, {n}."],
    odds: ["The odds, {n}. The discipline is up to you.", "Know the odds before you pay the fee, {n}.", "Their rules, your numbers, {n}."],
    news: ["The world, {n}. It moves the price before you do.", "Know what's coming, {n}. Then decide.", "The red folders, {n}. Respect them."],
    calendarUp: ["A handsome month, {n}.", "Green suits you, {n}.", "The month is going to plan, {n}."],
    calendarDown: ["A testing month, {n}. Trade smaller.", "We've had better months, {n}. We'll have them again."],
    calendar: ["A clean page, {n}. Use it well.", "Nothing on the books yet, {n}."],
    settings: ["Everything where you left it, {n}.", "Your rules, {n}."],
  };

  const partOfDay = (h) => (h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night");

  // Which set of lines fits: `pnl` is today's (home) or the month's (calendar); null means no trades.
  function mood(page, { hour, pnl = null }) {
    if (page === "home") return pnl > 0 ? "up" : pnl < 0 ? "down" : partOfDay(hour);
    if (page === "calendar") return pnl > 0 ? "calendarUp" : pnl < 0 ? "calendarDown" : "calendar";
    return LINES[page] ? page : partOfDay(hour);
  }
  // "Name one, name two" -> both, used in turn.
  const names = (display, also) => [display, ...String(also || "").split(",")].map((s) => String(s || "").trim()).filter(Boolean);
  // Same `turn`, same line, so it doesn't change while you're reading it.
  function line(key, who, turn = 0) {
    const set = LINES[key];
    return set[turn % set.length].replace("{n}", who.length ? who[turn % who.length] : "you");
  }

  const Voice = { LINES, partOfDay, mood, names, line };
  if (typeof module !== "undefined" && module.exports) module.exports = Voice;
  else root.Voice = Voice;
})(typeof window !== "undefined" ? window : globalThis);
