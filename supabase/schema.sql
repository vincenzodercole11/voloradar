-- VoloRadar Multi-User Schema for Supabase
-- Run this SQL in Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Il mio Viaggio',
  origin text,
  destination text,
  departure_date text,
  return_date text,
  flight_json jsonb,
  hotel_json jsonb,
  days_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trips_user_updated
  on public.trips (user_id, updated_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_trips_updated_at on public.trips;
create trigger trg_trips_updated_at
  before update on public.trips
  for each row
  execute function public.set_updated_at();

alter table public.trips enable row level security;

drop policy if exists "Users can view own trips" on public.trips;
create policy "Users can view own trips"
  on public.trips for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own trips" on public.trips;
create policy "Users can insert own trips"
  on public.trips for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own trips" on public.trips;
create policy "Users can update own trips"
  on public.trips for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own trips" on public.trips;
create policy "Users can delete own trips"
  on public.trips for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.traveler_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_origin text,
  default_origin_label text,
  active_group_id text,
  groups_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_traveler_profiles_updated_at on public.traveler_profiles;
create trigger trg_traveler_profiles_updated_at
  before update on public.traveler_profiles
  for each row
  execute function public.set_updated_at();

alter table public.traveler_profiles enable row level security;

drop policy if exists "Users can view own profile" on public.traveler_profiles;
create policy "Users can view own profile"
  on public.traveler_profiles for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own profile" on public.traveler_profiles;
create policy "Users can insert own profile"
  on public.traveler_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own profile" on public.traveler_profiles;
create policy "Users can update own profile"
  on public.traveler_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Read-only link to a trip: the owner creates a secret token, anyone with the link can read that one trip.
alter table public.trips add column if not exists share_token text unique;

create or replace function public.share_trip(trip uuid)
returns text
language sql
security invoker
set search_path = ''
as $$
  update public.trips
     set share_token = coalesce(share_token, replace(gen_random_uuid()::text, '-', ''))
   where id = trip and user_id = (select auth.uid())
  returning share_token;
$$;

create or replace function public.unshare_trip(trip uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.trips set share_token = null
   where id = trip and user_id = (select auth.uid());
$$;

-- Runs with the owner's rights on purpose: it returns only the trip that matches the secret token.
create or replace function public.shared_trip(token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select (days_json - 'jobs') || jsonb_build_object('id', id)
    from public.trips
   where share_token = token and length(token) >= 32 and jsonb_typeof(days_json) = 'object';
$$;

revoke all on function public.share_trip(uuid) from public, anon;
revoke all on function public.unshare_trip(uuid) from public, anon;
revoke all on function public.shared_trip(text) from public;
grant execute on function public.share_trip(uuid) to authenticated;
grant execute on function public.unshare_trip(uuid) to authenticated;
grant execute on function public.shared_trip(text) to anon, authenticated;
