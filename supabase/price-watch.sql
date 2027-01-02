-- Daily price checks for saved trips. Run after schema.sql.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.price_checks (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind ~ '^(flight|hotel[1-9]?)$'),
  sig text not null,
  checked_at timestamptz not null default now(),
  items jsonb not null default '[]'::jsonb
);
create index if not exists idx_price_checks_user on public.price_checks (user_id, checked_at desc);
create index if not exists idx_price_checks_trip on public.price_checks (trip_id);
alter table public.price_checks enable row level security;
revoke all on public.price_checks from anon, authenticated;
grant select on public.price_checks to authenticated;
grant select, insert on public.price_checks to service_role;
drop policy if exists "Users can view own price checks" on public.price_checks;
create policy "Users can view own price checks"
  on public.price_checks for select to authenticated
  using ((select auth.uid()) = user_id);

-- Internal: when each trip is due. No policies, so only the service role can use it.
create table if not exists public.price_watch_state (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  next_at timestamptz not null
);
alter table public.price_watch_state enable row level security;
revoke all on public.price_watch_state from anon, authenticated;
grant select, insert, update on public.price_watch_state to service_role;

-- Takes the trips that are due and postpones them, so two runs never check the same trip.
create or replace function public.claim_price_checks(max_trips int)
returns table (trip_id uuid, user_id uuid, jobs jsonb)
language sql volatile security invoker set search_path = ''
as $$
  with due as (
    select t.id, t.user_id, t.days_json -> 'jobs' as jobs
    from public.trips t
    left join public.price_watch_state s on s.trip_id = t.id
    where t.days_json ->> 'watch' = 'true'
      and t.departure_date >= to_char(now(), 'YYYY-MM-DD')
      and (s.next_at is null or s.next_at <= now())
    order by s.next_at nulls first
    limit max_trips
  ), claimed as (
    insert into public.price_watch_state as s (trip_id, next_at)
    select due.id, now() + interval '2 hours' from due
    on conflict (trip_id) do update set next_at = excluded.next_at where s.next_at <= now()
    returning s.trip_id
  )
  select due.id, due.user_id, due.jobs from due join claimed on claimed.trip_id = due.id;
$$;
revoke all on function public.claim_price_checks(int) from public, anon, authenticated;
grant execute on function public.claim_price_checks(int) to service_role;

-- Devices that receive price drop notifications. Only known push services are accepted,
-- because the server sends requests to these addresses.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (
    length(endpoint) < 1000 and
    endpoint ~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
  ),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  updated_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
drop policy if exists "Users manage own devices" on public.push_subscriptions;
create policy "Users manage own devices"
  on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Key pair used to sign notifications, created by the function. No policies: service role only.
create table if not exists public.push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
grant select, insert, update on public.push_keys to service_role;

-- Prices to beat before sending the next notification
alter table public.price_watch_state add column if not exists refs jsonb not null default '{}'::jsonb;

-- Daytime only (UTC), so notifications do not arrive at night in Italy
select cron.schedule(
  'ourtrip-price-watch',
  '7,37 6-19 * * *',
  $$select net.http_post(
    url := 'https://rbmgccewdyskizzdspue.supabase.co/functions/v1/price-watch',
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )$$
);
