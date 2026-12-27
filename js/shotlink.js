// Pictures added by link instead of uploaded: which links are allowed, and where the picture itself lives.
// A trade keeps the link you pasted. TradingView share links open a page, so the picture's own address is worked out here.
"use strict";

(function (root) {
  // Only these sites may show a picture inside the journal. Keep in step with img-src in index.html.
  const IMAGE_HOSTS = ["s3.tradingview.com", "i.imgur.com", "i.gyazo.com"];
  const MAX = 500;

  // "Copy link" and hand-typed links both work. Returns a clean https link, or null.
  function clean(text) {
    let s = String(text ?? "").trim();
    if (!s || s.length > MAX || /\s/.test(s)) return null;
    if (/^http:\/\//i.test(s)) s = "https" + s.slice(4);
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
    let u;
    try { u = new URL(s); } catch { return null; }
    if (u.protocol !== "https:" || u.username || u.password || !/\.[a-z]{2,}$/i.test(u.hostname) || u.href.length > MAX) return null;
    return u.href;
  }

  // An uploaded screenshot is stored as a file path (or a data: URL in solo mode), a link as https://
  const isLink = (v) => /^https:\/\//i.test(v || "") && clean(v) !== null;

  // The picture behind a link, or null when it can only be opened.
  function imageUrl(link) {
    const href = clean(link);
    if (!href) return null;
    const u = new URL(href);
    if (/^([a-z]{2,3}\.)?tradingview\.com$/.test(u.hostname.replace(/^www\./, ""))) {
      const id = u.pathname.match(/^\/x\/([A-Za-z0-9]{6,16})\/?$/)?.[1];
      return id ? `https://s3.tradingview.com/snapshots/${id[0].toLowerCase()}/${id}.png` : null;
    }
    if (/^(www\.)?(imgur|gyazo)\.com$/.test(u.hostname)) {
      const id = u.pathname.match(/^\/([A-Za-z0-9]{5,40})$/)?.[1];
      return !id ? null : u.hostname.endsWith("imgur.com") ? `https://i.imgur.com/${id}.png` : `https://i.gyazo.com/${id}.png`;
    }
    return IMAGE_HOSTS.includes(u.hostname) ? href : null;
  }

  const site = (link) => { const h = clean(link); return h ? new URL(h).hostname.replace(/^www\./, "") : ""; };

  const api = { IMAGE_HOSTS, clean, isLink, imageUrl, site };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ShotLink = api;
})(typeof window !== "undefined" ? window : globalThis);
