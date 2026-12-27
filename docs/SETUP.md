# Turning on the shared journal (Supabase, free)

Until you do this, the site runs in **solo mode**: it works fully, but trades are saved only in the browser you use. These steps take about 15 minutes and only the person who owns the journal does them.

You never need to paste a key or password into a chat. Everything below happens in the Supabase dashboard and in `js/config.js`.

## 1. Create the project

1. Go to [supabase.com](https://supabase.com), sign up, and click **New project**.
2. Pick any name (for example `trade-journal`), set a database password (save it in your password manager; the app never uses it), and choose the region closest to you. The free plan is enough.

## 2. Create the tables and rules

1. Open `supabase/schema.sql` from this repo and scroll to the bottom. Replace `you@example.com` with your crew's emails, all lowercase, one per line:
   ```sql
   insert into public.allowed_emails (email) values
     ('cyril@example.com'),
     ('friend1@example.com'),
     ('friend2@example.com')
   on conflict do nothing;
   ```
2. In Supabase, open **SQL Editor → New query**, paste the whole file, and click **Run**. You should see "Success. No rows returned".

That creates:
- `trades`: everyone on the list can **see** every trade, but can only **add, edit or delete their own**. This is enforced by the database, not just the website.
- `profiles`: display names.
- `accounts`: each person's prop accounts (same rule: everyone can view, only the owner edits).
- `checkins`: each person's check-ins, only visible to them. The `crew_effort` function tells the crew that someone checked in, never what they answered.
- `reviews`: each person's day and week reviews, only visible to them.
- `playbook`: each person's page for each setup, only visible to them.
- `allowed_emails`: the invite list. Anyone not on it sees nothing, even if they get an account.
- A private `screenshots` storage bucket with the same rules.

To add someone later, run just the `insert` lines again with their email. To remove someone:
```sql
delete from public.allowed_emails where email = 'their@email.com';
```
That blocks them right away and hides them, their trades, accounts and payouts from everyone else. Nothing is deleted: add the email back and it all shows again. If they ask for their data to be deleted, also open **Authentication → Users**, find them, and **Delete user**: their trades and profile are removed with the account. Then open **Storage → screenshots**, **Storage → avatars** and **Storage → sounds** and delete the folder named with their user id in each, since storage files aren't removed automatically. The commented query at the end of section 4b in `schema.sql` lists any screenshots no trade points to.

## 3. Make sign-up invite only

1. Go to **Authentication → Sign In / Providers** (on older dashboards: **Authentication → Providers → Email**).
2. Turn **off** "Allow new users to sign up". Leave the Email provider itself on.

## 4. Create everyone's login

For each person (including you):

1. **Authentication → Users → Add user → Create new user**.
2. Enter their email and a temporary password, and tick **Auto Confirm User**.
3. Send them the temporary password privately. After signing in they can change it under **Settings → Change password**.

Using passwords instead of email links means you don't depend on Supabase's free email limits.

## 5. Connect the site

1. In Supabase, go to **Project Settings → API Keys** (or **Settings → API**).
2. Copy the **Project URL** and the **publishable** key (it starts with `sb_publishable_`). On older projects this is the **anon public** key. Do **not** use the `secret` / `service_role` key: the app refuses to start if you do.
3. Put them in `js/config.js`:
   ```js
   window.JOURNAL_CONFIG = {
     supabaseUrl: "https://YOUR-PROJECT.supabase.co",
     supabaseKey: "sb_publishable_...",
   };
   ```
4. Commit and push. GitHub Pages serves the site at `https://cyril-419.github.io/trade-journal/`.

The publishable key is designed to be public, so it's fine in a public repo: the rules from step 2 are what protect the data.

## 6. Check it

1. Open the site and sign in. You should land on Home with an empty P&L card.
2. Log a trade, then sign in as a friend in another browser: they should see your trade under **Everyone** and on **Crew**, but with no Edit or Delete buttons on it.

## Updating the database later

When a new version of the journal needs new tables or columns (for example, prop accounts, sessions and payouts were added after the first release), just run `supabase/schema.sql` again in the SQL Editor. It only adds what's missing and doesn't touch your data. Keep your real emails in the bottom section when you paste it.

## Moving solo trades over

If you logged trades in solo mode first: before step 5, go to **Settings → Export my CSV**. After signing in to the shared journal, use **Settings → Import CSV**. Screenshots don't transfer through CSV.

## Free tier notes

- Free projects pause after about a week with no activity. Open the Supabase dashboard and click **Restore** if that happens; no data is lost.
- Storage is 1 GB. Screenshots are shrunk to about 200 to 400 KB each before upload, so that's a few thousand screenshots.
