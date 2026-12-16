# WDT Trade Journal

The WDT group's shared trade journal, for a small crew trading **NQ, MNQ, ES, MES, gold (GC) and micro gold (MGC)**, built for prop firm traders. Log a trade in a few taps, see everyone's trades, and post a clean P&L card.

**Live:** `https://cyril-419.github.io/trade-journal/` (GitHub Pages).
Without setup it runs in **solo mode** (saved in your browser). To share it with the crew, follow **[SETUP.md](SETUP.md)**.

## Features

- **Futures trade form**: instrument, long/short, minis or micros, win/loss/BE, entry, exit, stop, take profit, date, fees, setup, chart screenshot (pick, drag or paste) and notes. P&L uses real point values ($20 NQ, $2 MNQ, $50 ES, $5 MES, $100 GC, $10 MGC) and shows points, ticks and R live. Tapping Win or Loss fills the exit from your TP or SL; a stop on the wrong side is flagged.
- **P&L share card** on Home: Day, Week, Month or Year. Save it as a 1080×1350 image (or share it straight from your phone). "Hide $" switches it to R.
- **Shared journal** (Supabase): real logins, invite-only list, everyone can view everyone's trades, only you can edit or delete yours. Enforced by database rules.
- **Crew** leaderboard by period, **Journal** with filters (instrument, side, result, dates), **Analytics** by instrument, setup, weekday and side, **Calendar** of daily P&L, equity curve, win rate, profit factor, average R, drawdown.
- **UI**: glass design, tap pill glide, hold to confirm (delete), pulse to confirm (save), skeleton loading handoff, menus and sheets that open from where you tapped, velocity tilt on the P&L card, and an exploded-view intro. Respects "reduce motion".

## Files

```
index.html      page structure
styles.css      glass theme, layout, animations, mobile layout
stats.js        all the trading math (futures P&L, R, periods, CSV), no DOM
store.js        data: Supabase (shared) or localStorage (solo), same API
fx.js           pill glide, hold/pulse to confirm, menus, sheets, tilt
share.js        the P&L card and its PNG export
app.js          screens, forms and events
config.js       your Supabase URL and publishable key (empty = solo mode)
supabase/schema.sql   tables, invite list and security rules
vendor/         Chart.js 4.6.3 and supabase-js 2.120.1, served from this repo (no CDN)
tests/          unit tests for stats.js
```

## Security

- **Database rules (RLS)** do the real protection: invite list, view-all, edit-own, and the same for screenshots, which sit in a private bucket and load through short-lived links.
- The app refuses to start with a Supabase secret/service_role key in `config.js`.
- **No XSS**: user text is always inserted with `textContent`, never `innerHTML`. A strict Content Security Policy allows scripts only from this site.
- **CSV formula injection guard** on export, validation on import with per-row errors.
- Libraries are vendored, so a compromised CDN can't change the site.

## Tests

```bash
node --test
```

## Privacy and terms

- **[PRIVACY.md](PRIVACY.md)**: what the journal stores, who can see it, which services it runs on, and how to get your data deleted.
- **[TERMS.md](TERMS.md)**: the ground rules for the group, including that nothing here is financial advice.
