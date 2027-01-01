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
