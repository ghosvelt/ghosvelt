-- GHOSVELT public counters for Supabase (run once in SQL Editor)
-- Stores a SHA-256 visitor hash, never the original IP address.

create table if not exists public.ghosvelt_events (
  id bigint generated always as identity primary key,
  visitor_hash text not null check (visitor_hash ~ '^[a-f0-9]{64}$'),
  event_type text not null check (event_type in ('visit', 'download', 'lyrics')),
  event_day date not null,
  track_id text null,
  created_at timestamptz not null default now(),
  check (
    (event_type = 'visit' and track_id is null) or
    (event_type in ('download', 'lyrics') and track_id ~ '^[a-z0-9-]{1,80}$')
  )
);

create unique index if not exists ghosvelt_unique_daily_visit
  on public.ghosvelt_events(visitor_hash, event_day)
  where event_type = 'visit';
create unique index if not exists ghosvelt_unique_track_action
  on public.ghosvelt_events(visitor_hash, event_type, track_id)
  where event_type in ('download', 'lyrics');

create table if not exists public.ghosvelt_counters (
  counter_key text primary key,
  total bigint not null default 0 check (total >= 0)
);
insert into public.ghosvelt_counters(counter_key, total)
values ('site_visits', 0) on conflict (counter_key) do nothing;

alter table public.ghosvelt_events enable row level security;
alter table public.ghosvelt_counters enable row level security;
revoke all on public.ghosvelt_events from anon, authenticated;
revoke all on public.ghosvelt_counters from anon, authenticated;

create or replace function public.record_site_visit(p_visitor_hash text, p_day date)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare inserted_rows integer; current_total bigint;
begin
  if p_visitor_hash is null or p_visitor_hash !~ '^[a-f0-9]{64}$' or p_day is null then
    raise exception 'Invalid visit parameters';
  end if;
  insert into public.ghosvelt_events(visitor_hash, event_type, event_day, track_id)
  values (p_visitor_hash, 'visit', p_day, null)
  on conflict (visitor_hash, event_day) where event_type = 'visit' do nothing;
  get diagnostics inserted_rows = row_count;
  if inserted_rows = 1 then
    insert into public.ghosvelt_counters(counter_key, total)
    values ('site_visits', 1)
    on conflict (counter_key) do update set total = public.ghosvelt_counters.total + 1
    returning total into current_total;
  else
    select total into current_total from public.ghosvelt_counters where counter_key = 'site_visits';
  end if;
  return coalesce(current_total, 0);
end;
$$;

create or replace function public.record_track_action(p_visitor_hash text, p_track_id text, p_action text)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare inserted_rows integer; current_total bigint; counter_name text;
begin
  if p_visitor_hash is null or p_visitor_hash !~ '^[a-f0-9]{64}$'
     or p_track_id is null or p_track_id !~ '^[a-z0-9-]{1,80}$'
     or p_action is null or p_action not in ('download', 'lyrics') then
    raise exception 'Invalid track action parameters';
  end if;
  counter_name := 'track:' || p_track_id || ':' || case when p_action = 'download' then 'downloads' else 'lyrics' end;
  insert into public.ghosvelt_events(visitor_hash, event_type, event_day, track_id)
  values (p_visitor_hash, p_action, (now() at time zone 'utc')::date, p_track_id)
  on conflict (visitor_hash, event_type, track_id)
    where event_type in ('download', 'lyrics') do nothing;
  get diagnostics inserted_rows = row_count;
  if inserted_rows = 1 then
    insert into public.ghosvelt_counters(counter_key, total)
    values (counter_name, 1)
    on conflict (counter_key) do update set total = public.ghosvelt_counters.total + 1
    returning total into current_total;
  else
    select total into current_total from public.ghosvelt_counters where counter_key = counter_name;
  end if;
  return coalesce(current_total, 0);
end;
$$;

create or replace function public.get_public_stats()
returns table(counter_key text, total bigint)
language sql
security definer
set search_path = public, pg_temp
as $$
  select c.counter_key, c.total from public.ghosvelt_counters c;
$$;

revoke all on function public.record_site_visit(text, date) from public;
revoke all on function public.record_track_action(text, text, text) from public;
revoke all on function public.get_public_stats() from public;
grant execute on function public.record_site_visit(text, date) to anon;
grant execute on function public.record_track_action(text, text, text) to anon;
grant execute on function public.get_public_stats() to anon;
