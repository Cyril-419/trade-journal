-- Trade Journal: shared database for the crew.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run again: it only creates what is missing and resets the policies.

-- 1. Invite list ---------------------------------------------------------------
-- Only emails in this table can see or write anything, even if someone manages to
-- create an account. Add your crew's emails at the bottom of this file.
create table if not exists public.allowed_emails (
  email text primary key check (email = lower(email))
);
alter table public.allowed_emails enable row level security;
-- No policies on purpose: the app can't read or change the list. Edit it here in SQL.

create or replace function public.is_member()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.allowed_emails
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_member() from public;
grant execute on function public.is_member() to authenticated;

-- Everyone with a login whose email is on the invite list. Shared rows are only shown while their owner is
-- in here, so taking an email off the list hides that person and everything they logged. Nothing is deleted:
-- put the email back and it all shows again.
create or replace function public.crew_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select u.id from auth.users u
  join public.allowed_emails a on a.email = lower(u.email)
  where public.is_member();
$$;
revoke all on function public.crew_ids() from public, anon;
grant execute on function public.crew_ids() to authenticated;

-- 2. Profiles (display names) --------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "members read profiles" on public.profiles;
drop policy if exists "insert own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "members read profiles" on public.profiles
  for select to authenticated using (id in (select public.crew_ids()));
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid() and public.is_member());
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and public.is_member());

-- 3. Trades --------------------------------------------------------------------
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  symbol text not null check (char_length(symbol) between 1 and 12),
  side text not null check (side in ('long', 'short')),
  qty integer not null check (qty > 0),
  entry numeric not null check (entry > 0),
  exit numeric not null check (exit > 0),
  stop numeric check (stop > 0),
  target numeric check (target > 0),
  fees numeric not null default 0 check (fees >= 0),
  setup text not null default '' check (char_length(setup) <= 40),
  notes text not null default '' check (char_length(notes) <= 2000),
  screenshot text, -- path inside the "screenshots" storage bucket, or an https link to a picture
  created_at timestamptz not null default now()
);
create index if not exists trades_user_date on public.trades (user_id, date);
alter table public.trades enable row level security;

-- Everyone on the list can VIEW the trades of everyone else on it. You can only ADD, EDIT or DELETE your own.
drop policy if exists "members read trades" on public.trades;
drop policy if exists "insert own trades" on public.trades;
drop policy if exists "update own trades" on public.trades;
drop policy if exists "delete own trades" on public.trades;
create policy "members read trades" on public.trades
  for select to authenticated using (user_id in (select public.crew_ids()));
create policy "insert own trades" on public.trades
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own trades" on public.trades
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own trades" on public.trades
  for delete to authenticated using (user_id = auth.uid() and public.is_member());


-- 3b. Prop accounts + import fields --------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  firm text not null default '' check (char_length(firm) <= 40),
  kind text not null default 'eval' check (kind in ('eval', 'funded', 'personal')),
  size numeric not null check (size > 0),
  daily_loss numeric check (daily_loss > 0),
  max_dd numeric check (max_dd > 0),
  dd_type text not null default 'eod' check (dd_type in ('eod', 'intraday', 'static')),
  dd_locks boolean not null default true,
  lock_buffer numeric not null default 0 check (lock_buffer >= 0),
  profit_target numeric check (profit_target > 0),
  platform_account text not null default '' check (char_length(platform_account) <= 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.accounts enable row level security;
drop policy if exists "members read accounts" on public.accounts;
drop policy if exists "insert own accounts" on public.accounts;
drop policy if exists "update own accounts" on public.accounts;
drop policy if exists "delete own accounts" on public.accounts;
create policy "members read accounts" on public.accounts
  for select to authenticated using (user_id in (select public.crew_ids()));
create policy "insert own accounts" on public.accounts
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own accounts" on public.accounts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own accounts" on public.accounts
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

alter table public.accounts add column if not exists lock_buffer numeric not null default 0 check (lock_buffer >= 0);
alter table public.trades add column if not exists account_id uuid references public.accounts (id) on delete set null;
alter table public.trades add column if not exists entry_time text check (entry_time ~ '^\d{2}:\d{2}$');
alter table public.trades add column if not exists exit_time text check (exit_time ~ '^\d{2}:\d{2}$');
alter table public.trades add column if not exists copy_group uuid; -- same trade copied to several accounts
create index if not exists trades_copy_group on public.trades (copy_group) where copy_group is not null;
alter table public.trades add column if not exists import_key text check (char_length(import_key) <= 80);
create unique index if not exists trades_user_import_key on public.trades (user_id, import_key);

-- A trade can only be put on an account its owner owns.
create or replace function public.check_trade_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.account_id is not null and not exists (
    select 1 from public.accounts where id = new.account_id and user_id = new.user_id) then
    raise exception 'That account belongs to someone else';
  end if;
  return new;
end $$;
drop trigger if exists trades_account_owner on public.trades;
create trigger trades_account_owner before insert or update on public.trades
  for each row execute function public.check_trade_account();

-- 3c. Sessions + payouts --------------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
alter table public.trades add column if not exists session text check (session in ('asia', 'london', 'nyam', 'nypm'));

-- 3c-2. Forex and options ---------------------------------------------------------
-- Trades from before this are futures. Lots can be 0.50, and an option can close at 0.
alter table public.trades add column if not exists kind text not null default 'futures' check (kind in ('futures', 'forex', 'options'));
alter table public.trades add column if not exists opt_type text check (opt_type in ('call', 'put'));
alter table public.trades add column if not exists strike numeric check (strike > 0);
alter table public.trades add column if not exists expiry date;
do $$ begin
  if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'trades' and column_name = 'qty') = 'integer' then
    alter table public.trades alter column qty type numeric;
  end if;
end $$;
alter table public.trades drop constraint if exists trades_exit_check;
alter table public.trades add constraint trades_exit_check check (exit > 0 or (kind = 'options' and exit = 0));
alter table public.trades drop constraint if exists trades_kind_fields;
alter table public.trades add constraint trades_kind_fields check (
  (kind = 'forex' or qty = trunc(qty))
  and case when kind = 'options' then opt_type is not null and strike is not null and expiry is not null
      else opt_type is null and strike is null and expiry is null end);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  date date not null,
  amount numeric not null check (amount > 0 and amount <= 10000000),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists payouts_user_date on public.payouts (user_id, date);
alter table public.payouts enable row level security;
drop policy if exists "members read payouts" on public.payouts;
drop policy if exists "insert own payouts" on public.payouts;
drop policy if exists "update own payouts" on public.payouts;
drop policy if exists "delete own payouts" on public.payouts;
create policy "members read payouts" on public.payouts
  for select to authenticated using (user_id in (select public.crew_ids()));
create policy "insert own payouts" on public.payouts
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own payouts" on public.payouts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own payouts" on public.payouts
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- A payout can only be put on an account its owner owns.
create or replace function public.check_payout_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.account_id is not null and not exists (
    select 1 from public.accounts where id = new.account_id and user_id = new.user_id) then
    raise exception 'That account belongs to someone else';
  end if;
  return new;
end $$;
drop trigger if exists payouts_account_owner on public.payouts;
create trigger payouts_account_owner before insert or update on public.payouts
  for each row execute function public.check_payout_account();

-- 3d. Mindset answers ------------------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- Private: trades are visible to the whole crew, but these answers only to the person who wrote them.
create table if not exists public.trade_mindset (
  trade_id uuid primary key references public.trades (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan text check (plan in ('yes', 'no')),
  broke text[] not null default '{}' check (broke <@ array['chased', 'nosetup', 'size', 'stop', 'early', 'revenge']),
  focus smallint check (focus between 1 and 5),
  confidence smallint check (confidence between 1 and 5),
  created_at timestamptz not null default now()
);
create index if not exists trade_mindset_user on public.trade_mindset (user_id);
alter table public.trade_mindset enable row level security;
drop policy if exists "read own mindset" on public.trade_mindset;
drop policy if exists "insert own mindset" on public.trade_mindset;
drop policy if exists "update own mindset" on public.trade_mindset;
drop policy if exists "delete own mindset" on public.trade_mindset;
create policy "read own mindset" on public.trade_mindset
  for select to authenticated using (user_id = auth.uid() and public.is_member());
create policy "insert own mindset" on public.trade_mindset
  for insert to authenticated with check (user_id = auth.uid() and public.is_member()
    and exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));
create policy "update own mindset" on public.trade_mindset
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member()
    and exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));
create policy "delete own mindset" on public.trade_mindset
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- 3e. Notebook ------------------------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- Private, like the mindset answers: a note is only visible to the person who wrote it.
-- trade_ids are the trades a note links to. A deleted trade simply drops off the note.
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('plan', 'lesson', 'note')),
  title text not null default '' check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 20000),
  week date check (extract(isodow from week) = 1),
  trade_ids uuid[] not null default '{}' check (cardinality(trade_ids) <= 50),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'plan') = (week is not null))
);
create index if not exists notes_user on public.notes (user_id);
-- One plan a week each.
create unique index if not exists notes_one_plan_a_week on public.notes (user_id, week) where kind = 'plan';
alter table public.notes enable row level security;
drop policy if exists "read own notes" on public.notes;
drop policy if exists "insert own notes" on public.notes;
drop policy if exists "update own notes" on public.notes;
drop policy if exists "delete own notes" on public.notes;
create policy "read own notes" on public.notes
  for select to authenticated using (user_id = auth.uid() and public.is_member());
create policy "insert own notes" on public.notes
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own notes" on public.notes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own notes" on public.notes
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- 3f. Check-ins and crew ranks ----------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- Private: how you rated yourself before trading is only visible to you. One a day.
create table if not exists public.checkins (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null, -- the trading day it's for: weekends count as Monday
  energy smallint not null check (energy between 1 and 5),
  focus smallint not null check (focus between 1 and 5),
  calm smallint not null check (calm between 1 and 5),
  checks jsonb not null default '[]' check (jsonb_typeof(checks) = 'array' and pg_column_size(checks) <= 4000),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.checkins enable row level security;
drop policy if exists "read own checkins" on public.checkins;
drop policy if exists "insert own checkins" on public.checkins;
drop policy if exists "update own checkins" on public.checkins;
drop policy if exists "delete own checkins" on public.checkins;
-- A check-in is for now: days can't be filled in afterwards. The range leaves room for time zones and weekends.
create policy "read own checkins" on public.checkins
  for select to authenticated using (user_id = auth.uid() and public.is_member());
create policy "insert own checkins" on public.checkins
  for insert to authenticated with check (user_id = auth.uid() and public.is_member()
    and day between current_date - 1 and current_date + 3);
create policy "update own checkins" on public.checkins
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member()
    and day between current_date - 1 and current_date + 3);
create policy "delete own checkins" on public.checkins
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- Everyone's rank is shown to the crew, and part of it comes from the two private tables. This hands out
-- only that someone checked in (day and time) and which trades have the plan question answered. Never the
-- ratings, the checklist, or whether the plan was followed.
create or replace function public.crew_effort() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.is_member() then jsonb_build_object(
    'checkins', coalesce((select jsonb_agg(jsonb_build_object('user_id', user_id, 'day', day, 'at', created_at)) from public.checkins
      where user_id in (select public.crew_ids())), '[]'),
    'answered', coalesce((select jsonb_agg(trade_id) from public.trade_mindset where plan is not null
      and user_id in (select public.crew_ids())), '[]')) end;
$$;
revoke all on function public.crew_effort() from public, anon;
grant execute on function public.crew_effort() to authenticated;

-- 3g. Today's plan and reviews ------------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- The plan for the day sits on the check-in, so it's private in the same way: { bias, levels, rule }.
alter table public.checkins add column if not exists plan jsonb not null default '{}'
  check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) <= 2000);
-- Private: how you say a day or a week went is only visible to you. One review for each.
create table if not exists public.reviews (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period text not null check (period in ('day', 'week')),
  start date not null, -- the trading day, or the Monday of the week
  score smallint not null check (score between 1 and 5),
  worked text not null default '' check (char_length(worked) <= 1000),
  change text not null default '' check (char_length(change) <= 1000),
  focus text not null default '' check (char_length(focus) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, period, start),
  check (period = 'day' or extract(isodow from start) = 1)
);
alter table public.reviews enable row level security;
drop policy if exists "read own reviews" on public.reviews;
drop policy if exists "insert own reviews" on public.reviews;
drop policy if exists "update own reviews" on public.reviews;
drop policy if exists "delete own reviews" on public.reviews;
create policy "read own reviews" on public.reviews
  for select to authenticated using (user_id = auth.uid() and public.is_member());
create policy "insert own reviews" on public.reviews
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own reviews" on public.reviews
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own reviews" on public.reviews
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- 3h. A more detailed check-in ----------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- Same table, same rules: only you can read them. Empty on check-ins from before these were asked.
alter table public.checkins add column if not exists patience smallint check (patience between 1 and 5);
alter table public.checkins add column if not exists confidence smallint check (confidence between 1 and 5);
alter table public.checkins add column if not exists headspace smallint check (headspace between 1 and 5);
alter table public.checkins add column if not exists sleep text check (sleep in ('under5', '5to6', '7to8', '9plus'));
alter table public.checkins add column if not exists pulls text[] not null default '{}'
  check (pulls <@ array['loss', 'win', 'missed', 'money', 'rush', 'bored']);

-- 3i. Payout tracker and playbook --------------------------------------------------
-- (Safe to run on an existing journal: it only adds what's missing.)
-- Which payout plan an account is on: { plan } or { plan: "custom", days, dayMin, ... }. See js/payday.js.
alter table public.accounts add column if not exists payout_rules jsonb
  check (jsonb_typeof(payout_rules) = 'object' and pg_column_size(payout_rules) <= 1000);
-- Private: your page for each setup is only visible to you.
create table if not exists public.playbook (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  about text not null default '' check (char_length(about) <= 200),
  video text not null default '' check (char_length(video) <= 300),
  rules text not null default '' check (char_length(rules) <= 4000),
  avoid text not null default '' check (char_length(avoid) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists playbook_one_page_a_setup on public.playbook (user_id, lower(name));
alter table public.playbook enable row level security;
drop policy if exists "read own playbook" on public.playbook;
drop policy if exists "insert own playbook" on public.playbook;
drop policy if exists "update own playbook" on public.playbook;
drop policy if exists "delete own playbook" on public.playbook;
create policy "read own playbook" on public.playbook
  for select to authenticated using (user_id = auth.uid() and public.is_member());
create policy "insert own playbook" on public.playbook
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own playbook" on public.playbook
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own playbook" on public.playbook
  for delete to authenticated using (user_id = auth.uid() and public.is_member());

-- 4. Screenshot storage --------------------------------------------------------
-- Private bucket. Files live at <user id>/<file>. Members can view all, upload/delete only their own.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "members view screenshots" on storage.objects;
drop policy if exists "upload own screenshots" on storage.objects;
drop policy if exists "delete own screenshots" on storage.objects;
create policy "members view screenshots" on storage.objects
  for select to authenticated using (
    bucket_id = 'screenshots' and (storage.foldername(name))[1] in (select public.crew_ids()::text));
create policy "upload own screenshots" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'screenshots' and public.is_member()
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own screenshots" on storage.objects
  for delete to authenticated using (
    bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4a. Profile pictures --------------------------------------------------------
-- Private bucket, files at <user id>/<file>. Members can view all, change only their own.
-- (Safe to run on an existing journal: it only adds what's missing.)
alter table public.profiles add column if not exists avatar text
  check (avatar is null or (char_length(avatar) <= 120 and split_part(avatar, '/', 1) = id::text));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "members view avatars" on storage.objects;
drop policy if exists "upload own avatar" on storage.objects;
drop policy if exists "delete own avatar" on storage.objects;
create policy "members view avatars" on storage.objects
  for select to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] in (select public.crew_ids()::text));
create policy "upload own avatar" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and public.is_member()
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own avatar" on storage.objects
  for delete to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4a2. Sounds ------------------------------------------------------------------
-- Private bucket. Own clips are at <user id>/<file>, and only that member can reach them.
-- The set everyone hears is at shared/win.mp3, shared/loss.mp3 and shared/payout.mp3: members can
-- only play it. To change one, add a new name (win-2.mp3) in the dashboard and delete the old file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sounds', 'sounds', false, 3145728, array['audio/wav', 'audio/mpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "read own sounds" on storage.objects;
drop policy if exists "members read shared sounds" on storage.objects;
drop policy if exists "upload own sounds" on storage.objects;
drop policy if exists "delete own sounds" on storage.objects;
create policy "read own sounds" on storage.objects
  for select to authenticated using (
    bucket_id = 'sounds' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "members read shared sounds" on storage.objects
  for select to authenticated using (
    bucket_id = 'sounds' and (storage.foldername(name))[1] = 'shared' and public.is_member());
create policy "upload own sounds" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'sounds' and public.is_member()
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own sounds" on storage.objects
  for delete to authenticated using (
    bucket_id = 'sounds' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4b. Privacy hardening ---------------------------------------------------------
-- A trade can only point at a screenshot in its owner's own folder, so nobody can
-- attach (and keep alive) someone else's image.
-- An https link to a picture is fine too (js/shotlink.js decides which ones are shown).
create or replace function public.check_trade_screenshot() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.screenshot is not null
    and split_part(new.screenshot, '/', 1) <> new.user_id::text
    and not (new.screenshot ~ '^https://[^[:space:]]+$' and char_length(new.screenshot) <= 500) then
    raise exception 'A picture must be an https link or a file in your own folder';
  end if;
  return new;
end $$;
drop trigger if exists trades_screenshot_owner on public.trades;
create trigger trades_screenshot_owner before insert or update on public.trades
  for each row execute function public.check_trade_screenshot();

-- Only signed-in members get any access. Strip the default grants from anonymous
-- visitors so the tables can't be read or written without logging in, even if a
-- policy is ever loosened by mistake.
revoke all on public.allowed_emails from anon, authenticated;
revoke all on public.profiles from anon;
revoke all on public.trades from anon;
revoke all on public.accounts from anon;
revoke all on public.payouts from anon;
revoke all on public.trade_mindset from anon;
revoke all on public.notes from anon;
revoke all on public.reviews from anon;
revoke all on public.checkins from anon;

-- Signed-in users need table access for the rules above to apply. Newer Supabase
-- projects don't grant it automatically, so grant it here (the policies still decide
-- which rows each person can see or change).
grant select, insert, update, delete on public.profiles, public.trades, public.accounts, public.payouts, public.trade_mindset, public.notes, public.checkins, public.reviews, public.playbook to authenticated;

-- The trigger functions are only meant to run as triggers, never be called through the API.
revoke execute on function public.check_trade_account() from public, anon, authenticated;
revoke execute on function public.check_payout_account() from public, anon, authenticated;
revoke execute on function public.check_trade_screenshot() from public, anon, authenticated;

-- Screenshots left behind with no trade pointing at them (for example after a
-- removed member's trades were deleted). Run this to see them, then delete them in
-- Storage > screenshots. SQL can't delete storage files itself.
--   select o.name, o.created_at from storage.objects o
--   where o.bucket_id = 'screenshots'
--     and not exists (select 1 from public.trades t where t.screenshot = o.name);

-- 5. YOUR CREW -----------------------------------------------------------------
-- Replace these with real emails (lowercase), one line each, then Run again any time
-- you add someone. To remove someone: delete from public.allowed_emails where email = '...';
insert into public.allowed_emails (email) values
  ('you@example.com')
on conflict do nothing;
