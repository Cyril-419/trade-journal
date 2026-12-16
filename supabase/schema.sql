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
  for select to authenticated using (public.is_member());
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
  screenshot text, -- path inside the "screenshots" storage bucket
  created_at timestamptz not null default now()
);
create index if not exists trades_user_date on public.trades (user_id, date);
alter table public.trades enable row level security;

-- Everyone on the list can VIEW all trades. You can only ADD, EDIT or DELETE your own.
drop policy if exists "members read trades" on public.trades;
drop policy if exists "insert own trades" on public.trades;
drop policy if exists "update own trades" on public.trades;
drop policy if exists "delete own trades" on public.trades;
create policy "members read trades" on public.trades
  for select to authenticated using (public.is_member());
create policy "insert own trades" on public.trades
  for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own trades" on public.trades
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
create policy "delete own trades" on public.trades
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
  for select to authenticated using (bucket_id = 'screenshots' and public.is_member());
create policy "upload own screenshots" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'screenshots' and public.is_member()
    and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own screenshots" on storage.objects
  for delete to authenticated using (
    bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5. YOUR CREW -----------------------------------------------------------------
-- Replace these with real emails (lowercase), one line each, then Run again any time
-- you add someone. To remove someone: delete from public.allowed_emails where email = '...';
insert into public.allowed_emails (email) values
  ('you@example.com')
on conflict do nothing;
