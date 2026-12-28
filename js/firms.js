// The prop firms' logos, for the Accounts page. The pictures are in firms/ and belong to the firms.
// Firms are typed by hand, so a few spellings lead to the same logo. No DOM in here.
"use strict";

(function (root) {
  const VERSION = "?c=1"; // change it when a picture in firms/ changes, so devices fetch the new one
  const LOGOS = [
    ["apex", /^apex/], ["lucid", /^lucid/], ["topstep", /^topstep/], ["tradeify", /^tradeify/],
    ["myfundedfutures", /^(myfundedfutures|mffu)/], ["takeprofittrader", /^(takeprofit|tpt$)/], ["alphafutures", /^alphafutures/],
  ];
  function logo(firm) {
    const name = String(firm || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = LOGOS.find(([, is]) => is.test(name));
    return found ? `firms/${found[0]}.webp${VERSION}` : null;
  }
  const short = (firm) => firm.replace(/ Trading$/, "") || firm;

  const Firms = { LOGOS, logo, short };
  if (typeof module !== "undefined" && module.exports) module.exports = Firms;
  else root.Firms = Firms;
})(typeof window !== "undefined" ? window : globalThis);
