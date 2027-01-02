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

-- "Like" votes on a shared trip's activities, cast by whoever has the link (no account: a random id per device).
create table if not exists public.trip_votes (
  trip_id uuid not null references public.trips(id) on delete cascade,
  item_id text not null,
  voter text not null,
  created_at timestamptz not null default now(),
  primary key (trip_id, item_id, voter)
);
-- No policies on purpose: the table is reached only through the two functions below.
alter table public.trip_votes enable row level security;

create or replace function public.vote_item(token text, item text, who text, liked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t uuid;
begin
  select id into t from public.trips where share_token = token and length(token) >= 32;
  if t is null or length(item) not between 1 and 64 or length(who) not between 16 and 64 then return; end if;
  if liked then
    if (select count(*) from public.trip_votes v where v.trip_id = t) < 3000 then
      insert into public.trip_votes (trip_id, item_id, voter) values (t, item, who) on conflict do nothing;
    end if;
  else
    delete from public.trip_votes v where v.trip_id = t and v.item_id = item and v.voter = who;
  end if;
end;
$$;

create or replace function public.shared_votes(token text, who text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(s.item_id, jsonb_build_object('n', s.n, 'mine', s.mine)), '{}'::jsonb)
    from (
      select v.item_id, count(*) as n, bool_or(v.voter = who) as mine
        from public.trip_votes v
        join public.trips t on t.id = v.trip_id
       where t.share_token = token and length(token) >= 32
       group by v.item_id
    ) s;
$$;

revoke all on function public.vote_item(text, text, text, boolean) from public;
revoke all on function public.shared_votes(text, text) from public;
grant execute on function public.vote_item(text, text, text, boolean) to anon, authenticated;
grant execute on function public.shared_votes(text, text) to anon, authenticated;
