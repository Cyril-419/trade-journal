// The butler: a short line for the start screen and each page, and the captions on the P&L card.
// {n} is the trader's name. No DOM in here.
"use strict";

(function (root) {
  const LINES = {
    morning: ["Good morning, {n}. The market has been expecting you.", "Good morning, {n}. Coffee is on. So is London.", "There you are, {n}. The open can begin."],
    afternoon: ["Good afternoon, {n}. New York is in session.", "Good afternoon, {n}. Your desk is as you left it.", "Welcome back, {n}. Nothing moved without you."],
    evening: ["Good evening, {n}. I've kept the ledger open.", "Good evening, {n}. Shall we go over the day?", "Welcome back, {n}. The city is quiet tonight."],
    night: ["Still up, {n}? Very well. I'll leave a light on.", "The city sleeps, {n}. You, evidently, do not.", "Late again, {n}. I'd expect nothing less."],
    up: ["A profitable day, {n}. I'll have the car brought round.", "Well played, {n}. I shall tell no one.", "In the green, {n}. Do try to look surprised."],
    down: ["A scratch, {n}. We've survived worse.", "Not our day, {n}. The market opens again tomorrow.", "A bruise, {n}. Your coat is by the door, should you wish to stop."],
    journal: ["Every move you've made, {n}. Filed and dated.", "The records, {n}. They do not flatter.", "Your case files, {n}."],
    crew: ["Know the room, {n}.", "The table, {n}. See who's bluffing.", "I've been watching the others, {n}."],
    analytics: ["The numbers have been talking, {n}.", "Your habits, {n}. Some of them are even good.", "I found a pattern, {n}. It's you."],
    calendarUp: ["A handsome month, {n}.", "Green suits you, {n}.", "The month is going to plan, {n}."],
    calendarDown: ["A testing month, {n}. There are days left in it.", "We've had better months, {n}. We'll have them again."],
    calendar: ["Your month, {n}. Mostly unwritten.", "A clean page, {n}. Use it well."],
    settings: ["Everything where you left it, {n}.", "As you like it, {n}.", "The workshop, {n}. Mind the wiring."],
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

  // Captions for the card. {d} is the weekday.
  const CAPTIONS = {
    up: ["quiet day at the office.", "they still ask what i do.", "just another {d}.", "phone on silent.", "nobody needs to know.", "no meetings today."],
    down: ["cost of doing business.", "tuition.", "it comes back.", "still here."],
    flat: ["some days you just watch.", "patience is a position.", "nothing to report."],
  };
  // The slideshow: a line before the number, and one after.
  const STORY = {
    up: [["they ask what i do all day.", "anyway."], ["\u201cso what do you do for work?\u201d", "it's complicated."], ["left the party early.", "had to check something."]],
    down: [["not every night is a good one.", "see you tomorrow."], ["paid for a lesson today.", "class is over."]],
    flat: [["watched all day.", "didn't touch a thing."]],
  };
  const toneOf = (tone) => (CAPTIONS[tone] ? tone : "flat");
  const caption = (tone, i, date = new Date()) => {
    const set = CAPTIONS[toneOf(tone)];
    return set[i % set.length].replace("{d}", date.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase());
  };
  const story = (tone, i) => { const set = STORY[toneOf(tone)]; return set[i % set.length]; };

  const Voice = { LINES, CAPTIONS, STORY, partOfDay, mood, names, line, caption, story };
  if (typeof module !== "undefined" && module.exports) module.exports = Voice;
  else root.Voice = Voice;
})(typeof window !== "undefined" ? window : globalThis);
