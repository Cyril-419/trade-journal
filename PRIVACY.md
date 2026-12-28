# WDT Trade Journal: Privacy Policy

_Last updated: 28 December 2026_

WDT Trade Journal is a private, invite-only trade journal for the members of the WDT trading group. It is run by the group's organizer (Cyril), not by a company, and it is not offered to the public. This page explains, in plain language, what the journal stores, who can see it, and how to get it deleted.

## What the journal stores

**In the shared journal (when you are signed in):**

| Data | Why | Who can see it |
|---|---|---|
| Your email address | To sign you in and check you are on the invite list | The organizer (in the Supabase dashboard). Other members don't see it. |
| Your password | To sign you in. It is stored hashed by Supabase; nobody, including the organizer, can read it. | Nobody |
| Display name | Shown next to your trades and on the Crew board. It starts as the part of your email before the "@"; you can change it in Settings. | All members |
| Profile picture (optional) | Shown on the Crew board, the people menu and your P&L card. It's cropped to a small square in your browser before upload, and replacing or removing it deletes the old file. | All members, through short-lived private links. The storage bucket is not public. |
| Your trades: date, type (futures, forex or options), instrument, side, contracts or lots, entry, exit, stop, target, fees, setup, notes, and for options call or put, strike and expiry | The point of the journal | All members can view them. Only you can add, edit or delete yours. |
| Your prop and personal accounts: name, firm, type, size, drawdown and profit target rules, payout plan, and the platform account ID from your imports | To track each account's balance and limits, and to match imported trades to the right account | All members can view them. Only you can change yours. |
| Trade times and import IDs from platform exports (Tradovate, NinjaTrader, Rithmic, TopstepX) | So imported trades aren't added twice | All members |
| Each trade's session (Asia, London, NY AM, NY PM) | To show P&L by session | All members |
| Mindset answers (optional): whether you followed your plan, what broke it, focus and confidence | To show you what breaking your plan costs and how you trade after a loss | Only you. Other members can't see them in the journal. The organizer runs the database, so they could look there. |
| Notebook (optional): your weekly plans, lessons and notes, and which trades they link to | To plan your week and keep what your trades taught you | Only you. Other members can't see them in the journal. The organizer runs the database, so they could look there. |
| Check-ins (optional): your six ratings (energy, focus, patience, calm, confidence, headspace), hours of sleep, what was pulling at you, your checklist and your plan for the day | To show you how you trade on good and bad days | Only you. As with mindset answers, the organizer runs the database, so they could look there. |
| Reviews (optional): your score for a day or week, what worked, what to change and your focus | To help you see what you keep repeating | Only you. As with mindset answers, the organizer runs the database, so they could look there. |
| Playbook (optional): for each setup, a short description, a YouTube link, your rules and when to skip it | To keep the rules for your setups next to their results | Only you. As with your notebook, the organizer runs the database, so they could look there. |
| Rank points | Worked out from your trades, plus the day and time you checked in and which trades you answered the plan question on | All members can see your points, rank and streak, and the journal shares those check-in times and answered trades to work them out. It never shares your ratings, your checklist or whether you followed your plan. |
| Payouts you log: date, amount, account and an optional note | Shown on the calendar, your account balances and the Crew board | All members can view them. Only you can add, edit or delete yours. |
| Chart screenshots you attach | Shown with the trade | All members, through short-lived private links. The storage bucket is not public. |
| Sound clips you add for wins, losses and payouts (optional). Only the seconds that play are uploaded. | So they play on every device you sign in on | Only you. The storage bucket is not public. The organizer runs the database, so they could look there. |
| Links to chart pictures you paste (optional) | Shown with the trade | All members. The picture stays on the site it came from. |

**In your own browser only:**

- A copy of the sound clips you add, so they play at once.
- In solo mode (no shared journal), your trades and screenshots are kept in your browser's local storage and never leave your device.
- Small preferences: theme, last type and instrument used, fee per contract or lot, the cars you picked for Home, the last headlines shown on the News page, when the news banner last ran, the last review you closed on Home, and any extra name you ask to be called by.
- When signed in, Supabase keeps your login session in local storage so you stay signed in.
- When signed in, a copy of the journal as you last saw it (trades, accounts, payouts, names and profile pictures, and your own mindset answers, notebook, check-ins, reviews and playbook), so a refresh shows it right away. It is updated each time you use the journal. Signing out deletes it, and so does another login on the same browser. If you are removed from the invite list, it is deleted the next time the journal opens with a connection.
- The site's own files and pictures, so they don't download again on every visit.
- A trade or a note you started but haven't saved is kept on that device until you save it, cancel it or sign out.

**What the journal does not do:**

- No cookies for tracking, no analytics, no ads, no tracking pixels. Two things are embedded from other sites: a YouTube video you add to your playbook, whose player only loads when you press play, and TradingView's calendar on the News page, which only loads when you open its Forecasts tab and counts its own visits (see below).
- No fonts, scripts or libraries are loaded from other sites. Everything is served from the journal's own site, and the page's security policy blocks anything else except Supabase, pictures added by link from TradingView, Imgur or Gyazo, playbook videos from YouTube, the forecasts calendar from TradingView and, for headlines, GDELT (see below).
- Your data is not sold, shared with advertisers, or sent to any AI service.
- The journal doesn't ask for your real name, phone number, location or broker logins. Imported files are read inside your browser and only the trade fields above are saved, never the file itself. Platform account IDs are visible to the group, so leave that field empty if you'd rather keep them private.

## Services the journal runs on

- **GitHub Pages** (GitHub, Inc.) hosts the website files. Like any web host, GitHub may log technical data such as IP addresses when the site is loaded. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
- **Supabase** (Supabase, Inc.) stores the shared journal: logins, trades, display names and screenshots. Data is stored in the region the organizer chose when creating the project. See [Supabase's privacy policy](https://supabase.com/privacy).

- **The GDELT Project** supplies the headlines on the News page, from its own site or from its public files on Google Cloud. Only when you open that page, your browser asks GDELT for recent market headlines, so GDELT or Google can see your IP address, like any site you visit. The request is the same for everyone and carries nothing about you or your trades. Opening a headline takes you to that publisher's own site.
- **TradingView, Imgur and Gyazo** host pictures that members add by link. When you open a trade with one, or paste one, your browser loads the picture from that site, so the site can see your IP address. It isn't told which page or trade you came from. Deleting the trade removes the link, not the picture on that site.
- **TradingView** also supplies the calendar in the Forecasts tab on the News page. Opening that tab loads it inside its own frame, so TradingView can see your IP address and which site it is on, and it records how its calendar is used. It can't see your trades or anything else in the journal.
- **YouTube** (Google) hosts the videos you link in your playbook. Opening a setup with one loads its still picture from YouTube, and pressing play loads YouTube's player in its privacy-enhanced mode, so Google can see your IP address. The player is told which site it is on (YouTube won't play without that), not which setup you're reading.

Chart.js and supabase-js are open-source code libraries copied into the site itself; they don't send data anywhere on their own.

## Sharing outside the group

Nothing is shared outside the group by the journal. If you save or share a P&L card image, that image goes wherever you send it, and that is your choice. The card can hide dollar amounts ("Hide $").

## Keeping and deleting your data

- **Delete a trade:** deleting it also deletes its screenshot from storage.
- **Delete all your trades:** Settings → "Hold to delete all my trades and check-ins" removes every trade and check-in of yours, and every screenshot in your storage folder.
- **Delete a note:** open it and hold "Hold to delete". Deleting your trades keeps your notebook.
- **Delete a review:** open it from the Notebook page and hold "Hold to delete". Deleting your trades keeps your reviews.
- **Delete a playbook page:** open Playbook, tap Edit and hold "Hold to delete". Deleting your trades keeps your playbook.
- **Export your data:** Settings → Export my CSV downloads your trades at any time. Settings → Yearly report makes a PDF of your year inside your browser; it isn't uploaded anywhere.
- **Delete your account:** ask the organizer. They delete your login, which removes your profile, trades, accounts, payouts, notebook, check-ins, reviews and playbook, and then delete your screenshot and profile picture folders. See "To remove someone" in [SETUP.md](docs/SETUP.md).
- If you are removed from the invite list, you lose access straight away and other members stop seeing you and your trades, accounts and payouts. Your data stays saved until you ask for it to be deleted, and shows again if you're invited back.

## Security

Access is enforced by database rules (row level security), not just by the website: only people on the invite list can read anything, and only the owner of a trade can change it. Screenshots are in a private bucket. Sign-up is closed; accounts are created by the organizer.

No system is perfectly secure. If you think your account was used by someone else, tell the organizer so they can reset your password.

## Age

The journal is for adult members of the group only.

## Changes and contact

If this policy changes, the date at the top changes and the group will be told. Questions or requests: message the organizer in the group chat.
