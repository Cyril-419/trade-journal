# Cyn Journal

The WDT group's shared trade journal, for a small crew trading **NQ, MNQ, ES, MES, gold (GC) and micro gold (MGC)**, plus the seven major forex pairs and single calls and puts on stocks and indexes, built for prop firm traders. Log a trade in a few taps, see everyone's trades, and post a clean P&L card.

**Live:** `https://cyril-419.github.io/trade-journal/` (GitHub Pages).
Without setup it runs in **solo mode** (saved in your browser). To share it with the crew, follow **[SETUP.md](docs/SETUP.md)**.

## Features

- **Futures trade form**: instrument, long/short, minis or micros, win/loss/BE, entry, exit, stop, take profit, date, fees, setup, a picture of the trade (pick, drag or paste a screenshot, or paste a TradingView link) and notes. P&L uses real point values ($20 NQ, $2 MNQ, $50 ES, $5 MES, $100 GC, $10 MGC) and shows points, ticks and R live. Tapping Win or Loss fills the exit from your TP or SL; a stop on the wrong side is flagged.
- **Futures, forex and options**: a switch at the top of the trade form changes the fields to match. Forex takes lots and shows pips, with yen, franc and Canadian dollar results turned back into dollars at the exit price. Options take call or put, strike, expiry and the premiums, 100 shares a contract, and can expire worthless. Once you log a second type, Journal, Analytics and Calendar can show one type at a time. Imports and quick log read futures only.
- **Import from your platform**: drop in a CSV export from Tradovate (Performance, Orders or Fills), NinjaTrader 8 (Trades), Rithmic R|Trader Pro (order history) or TopstepX. Fills are paired first in, first out into flat-to-flat trades (scale-ins, scale-outs and flips handled). You see a preview first, and re-importing the same file skips trades you already have.
- **Prop accounts**: add each eval or funded account with its starting balance, max drawdown (trailing end of day, trailing intraday or static), daily loss limit and profit target. The Accounts page has a card for each account with its next payout or target, filters by firm, and is where you add, close, reopen or delete one (its trades and payouts are kept). Home lists each account's balance, room left before the drawdown floor, what's left of today's limit, and progress to target. Trades are tagged to an account, and imports match accounts by platform account ID. Presets for Lucid Trading, Tradeify and MyFundedFutures plans fill in the rules for you (`presets.js`; firms change rules often, so check them).
- **Pass odds**: plays an account forward 4,000 times against its rules (drawdown, daily limit, target, best-day rule) and shows how often it passes, how long that takes and what trading smaller or bigger would do. Uses your own trades once there are 20 over 10 trading days, or numbers you type in, and works for a firm's plan before you buy it. An estimate, not a promise. Runs in the browser (`odds.js`).
- **Lots of accounts (5 to 20+)**: add several accounts of the same plan in one go ("How many?" on the account form), log one trade to many accounts at once ("All Lucid (8)" chips), edit or delete all copies together, and see every account in a compact list grouped by firm with totals and a status dot. Copied trades count once for win rate and trade counts, while dollars add up across accounts. Imports from a trade copier link the copies automatically, and unknown platform accounts can be created in one click from a firm preset.
- **News**: a slim banner on Home counts down to the next big release (CPI, jobs, Fed, PPI, PCE, retail sales, ISM). It scrolls past once, goes away for an hour, and runs one extra time when a release is under 30 minutes out. The News page has a globe that unrolls into a flat map, the day's event risk, releases in New York time and yours, and market headlines placed where they're about, from the free GDELT news index. Release dates are copied from the official calendars into `news-data.js`, with the day each was last checked. **To update them:** re-read each source, fix the dates and set `checked`. After 45 days without a check the journal warns that times may be out of date. The 2027 dates run out in December 2027.
- **Sessions**: each trade is tagged Asia, London, NY AM or NY PM, picked from the entry time (by New York clock, using your time zone from Settings), and you can change it. Analytics shows P&L and win rate by session, and the Journal filters by it.
- **Edge score**: one number out of 100 on the Overview tab of Analytics, from win rate, profit factor, average R and how often you followed your plan, with the part that costs the most points called out. It needs 20 wins and losses first. Average R and plan sit out until 10 trades have a stop or an answer, and other people's scores never use their private plan answers (`edge.js`).
- **Mindset** (optional, private to you): on each trade, say if you followed your plan, what broke it, and rate focus and confidence 1 to 5. Analytics then shows what breaking the plan costs, how your next trade goes after a win or a loss, and revenge trades (opened within 15 minutes of a loss, or tagged). The after-a-loss numbers work on old trades too.
- **Notebook** (private to you): a plan for each week with that week's results beside it, lessons and notes linked to trades, and one of your own lessons brought back each day. Start a lesson from any trade. On phones it's next to Trades on the Journal tab. Unsaved writing is kept on the device.
- **Reviews** (private to you): after you've traded, review the day; once the market shuts, review the week. Your numbers are filled in, you score yourself from 1 to 5 and write what worked, what to change and one focus, which comes back the week after. The X on Home closes that review until the next one. The Notebook page keeps them and counts how many you've done in a row.
- **Today's plan** (private, optional): in the check-in, pick which way you lean, your levels and one rule. It stays on Home and above a new trade for the day, and shows beside that day's review.
- **Check-in**: before your first trade, rate your energy, focus, patience, calm, confidence and headspace, say how you slept and what might be pulling at you, and tick your own checklist. A cut-glass shape shows where you're strong and weak today against your usual. Your answers are private to you. Analytics then compares your results on sharp, okay and rough days.
- **Ranks**: ten ranks on the Crew page, from Rookie to Untouchable. Points come from checking in, logging trades within a week, using and respecting a stop, saying whether you followed your plan (yes or no pays the same), leaving notes, a daily challenge, sitting out and streaks. Profit and taking more trades earn nothing.
- **Payouts**: the Log sheet has a Trade / Payout switch (also "+ Payout" on Home and "Log a payout" in the ••• menu). A payout shows on the calendar, comes off that account's balance, adds to "Paid out" on the account cards and Home, and appears on the P&L card and the Crew board for that period. The Journal lists them; tap one to edit or hold to delete.
- **Payouts page**: your payouts as colourful cards in 3D. In the Garage they fly past in a tunnel and land as a giant screen with a car in front; every $10,000 paid out unlocks a car (Aventador, LaFerrari, Revuelto, Chiron) and the next one fills in from the front as you go. The Payouts view turns the cards behind the car. The full flight plays for a new payout, a tap skips it, and the eye hides your numbers. It only loads when opened, and lowers its sharpness on a slow device. Browsers without WebGL 2 get a list.
- **Profile pictures**: add one in Settings (cropped to a square and shrunk in the browser). It shows on the top bar, the people menu, the Crew board and the P&L card, including the saved image.
- **P&L share card** on Home: Day, Week, Month or Year. Save it as a 1080×1350 image (or share it straight from your phone). "Hide $" switches it to R.
- **Shared journal** (Supabase): real logins, invite-only list, everyone can view everyone's trades, only you can edit or delete yours. Enforced by database rules.
- **Crew** leaderboard by period, **Journal** with filters (instrument, side, result, dates), **Analytics** (weekday by session grid, best half hour, spread of results in R, and P&L by instrument, setup, weekday and side), **Calendar** of daily P&L with weekly totals (tap a day or week for its trades), current win or loss streak, equity curve, win rate, profit factor, average R, drawdown.
- **Sounds** when you log a win, a loss or a payout. Everyone gets the same shared set from private storage (the `shared` folder of the `sounds` bucket, not this repo), and Settings lets you swap in your own.
- **Phone tab bar**: five pages and More. More opens the bar upwards into a grid with Accounts, Notebook, Playbook, Check in, Payouts, Pass odds, News and Settings. On a computer seven pages are in the menu: Notebook and Playbook sit inside Journal, Payouts and Pass odds inside Accounts, and Settings in the menu under your name.
- **Analytics tabs**: Overview, Timing, Setups and Mindset. Overview opens with your week, what's working best and what's costing you most over the last 30 days, or all time until there are 20 trades in them (`insights.js`).
- **Trade form**: the basics first, the rest under Add details, which opens by itself when you edit a trade or a draft has details in it.
- **Update pill**: when a new version is out, open pages show a small "New update" pill with patch notes and Refresh. People who open the journal later see "Journal updated" once instead. **To announce an update:** add it at the top of `updates.json` (three short notes at most) and put the same id in the `update` tag in `index.html`. Skip it for small fixes.
- **UI**: glass design, tap pill glide, hold to confirm (delete), pulse to confirm (save), skeleton loading handoff, menus and sheets that open from where you tapped, velocity tilt on the P&L card, and a start screen where today's car lights up in the dark and you can move the light with your finger (`start.js`, plain WebGL). Respects "reduce motion".

## Files

```
index.html      page structure
updates.json    patch notes, newest first
cars-sw.js      keeps pictures and app files on the device (has to sit at the top level to work)
js/
  accounts-page.js  the Accounts page: cards, firm filter, closing and deleting
  app.js            screens, forms and events
  boot.js           shows an error instead of a blank page if startup fails
  carpics.js        loads the car pictures early and keeps them ready
  cars.js           the cars on Home and which one shows each day
  charts.js         the day dial, instrument lines, swelling bars and the losing streak warning (charts.css styles them)
  config.js         your Supabase URL and publishable key (empty = solo mode)
  edge.js           the edge score and what drags it down, no DOM
  firms.js          which logo goes with which prop firm (pictures in firms/)
  fx.js             pill glide, hold/pulse to confirm, menus, sheets, tilt
  garage.js         which cars your payouts have unlocked, no DOM
  globe.js          the globe and flat map, plain WebGL
  import.js         platform CSV import (Tradovate, NinjaTrader, Rithmic, TopstepX)
  kept.js           the copy of the journal kept on the device, so a refresh shows at once
  looks.js          how the car pictures and P&L line are drawn on each page
  mindset.js        plan breaks, after a loss, revenge trades, no DOM
  news-data.js      release dates, where they came from and when they were checked
  news-page.js      the News page and the news banner on Home
  news.js           release times, event risk, warnings, headline sorting, no DOM
  notebook-page.js  the Notebook page and the note sheet (notebook.css is its look)
  notebook.js       plans, lessons and notes: weeks, search, linked trades, no DOM
  odds.js           pass odds: the account simulation, no DOM
  payouts-page.js   the Payouts page: what's on screen, swipes, taps and the words on top (payouts.css styles it)
  payout-wall.js    its cards in 3D: the tunnel, the giant screen and the ring, plain WebGL (loaded when the page opens)
  payout-car.js     its 3D car, with three.js (loaded when the page opens, models in cars/3d/)
  payout-cards.js   the 14 card designs, drawn on canvas (loaded when the page opens)
  presets.js        prop firm plan presets (Lucid, Tradeify, MyFundedFutures, Apex, Topstep)
  ranks-ui.js       the ranks on Crew, the check-in sheet and its Analytics block (ranks.css styles them)
  ranks.js          points, ranks, streaks, daily challenges and check-in results, no DOM
  records.js        personal records, no DOM
  report.js         the yearly report: one person's year, drawn as a PDF in the browser
  review-page.js    the review sheet, its Notebook panel and the nudge on Home (review.css styles them)
  review.js         day and week reviews: numbers, streaks, which one is due, no DOM
  share.js          the P&L card and its PNG export
  shotlink.js       pictures by link: which links are allowed and where the picture is, no DOM
  sounds.js         win, loss and payout sounds, from clips you add
  stars.js          the night sky: the whole of Home with shooting stars, and behind the car on other pages (stars.css styles them)
  start.js          the start screen: today's car lit up in the dark, plain WebGL
  stats.js          all the trading math (futures P&L, R, periods, CSV), no DOM
  store.js          data: Supabase (shared) or localStorage (solo), same API
  updates.js        the "New update" pill and its patch notes
  tally.js          results on screen count up after a refresh
  voice.js          the butler's greetings
css/
  styles.css        base theme, layout, animations, mobile layout
  brand.css         the CYN look on top of it
  charts.css        charts
  looks.css         the cars and highlights on each page
  news.css          News page
  notebook.css      Notebook page
  place.css         the sunlit court behind the cars in light mode
  ranks.css         ranks and the check-in
  review.css        day and week reviews
  updates.css       the update pill
assets/         globe pictures (NASA, public domain) and country shapes (Natural Earth, public domain)
cars/           the car pictures. ink/ maps where each one is bright, so P&L text crossing it gets darker; light/ is light mode, light/place/ the court they stand in there. Credits in CREDITS.txt
docs/           setup guide
supabase/       database tables, invite list and security rules
tests/          unit tests for the math and the importers
vendor/         Chart.js 4.6.3, supabase-js 2.120.1, and jsPDF 4.2.1 with the Inter font (loaded only for the report), served from this repo (no CDN)
```

## Security

- **Database rules (RLS)** do the real protection: invite list, view-all, edit-own, and the same for screenshots, which sit in a private bucket and load through short-lived links.
- The app refuses to start with a Supabase secret/service_role key in `js/config.js`.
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
