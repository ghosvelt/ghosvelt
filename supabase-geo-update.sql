-- GHOSVELT: финальная миграция аналитики и приватных логов.
-- Выполнить в Supabase SQL Editor после supabase-setup.sql.
-- Все таблицы закрыты RLS; клиенту разрешён только EXECUTE на RPC.

alter table public.site_visits
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists device_info text,
  add column if not exists session_start timestamptz not null default now(),
  add column if not exists session_end timestamptz not null default now(),
  add column if not exists duration_seconds integer not null default 0;

alter table public.track_actions
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists device_info text;

create table if not exists public.private_visit_logs (
  session_key text primary key,
  visitor_hash text not null,
  ip_address text,
  country text,
  city text,
  device_info text,
  session_start timestamptz not null,
  session_end timestamptz not null default now(),
  duration_seconds integer not null default 0,
  log_line text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.private_action_logs (
  id bigint generated always as identity primary key,
  session_key text not null,
  visitor_hash text not null,
  action_type text not null check (action_type in ('download', 'lyrics')),
  track_title text not null,
  ip_address text,
  country text,
  city text,
  device_info text,
  log_line text not null,
  created_at timestamptz not null default now()
);

-- Доводим существующие приватные таблицы до ожидаемой структуры без удаления данных.
alter table public.private_visit_logs
  add column if not exists session_key text,
  add column if not exists visitor_hash text,
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists device_info text,
  add column if not exists session_start timestamptz,
  add column if not exists session_end timestamptz,
  add column if not exists duration_seconds integer not null default 0,
  add column if not exists log_line text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.private_action_logs
  add column if not exists session_key text,
  add column if not exists visitor_hash text,
  add column if not exists action_type text,
  add column if not exists track_title text,
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists device_info text,
  add column if not exists log_line text,
  add column if not exists created_at timestamptz not null default now();

alter table public.site_visits enable row level security;
alter table public.track_actions enable row level security;
alter table public.private_visit_logs enable row level security;
alter table public.private_action_logs enable row level security;

revoke all on public.site_visits from public, anon, authenticated;
revoke all on public.track_actions from public, anon, authenticated;
revoke all on public.private_visit_logs from public, anon, authenticated;
revoke all on public.private_action_logs from public, anon, authenticated;

-- Удаляем старые варианты сигнатур, чтобы PostgREST не выбирал неоднозначную RPC.
drop function if exists public.record_site_visit(text);
drop function if exists public.record_site_visit(text, text, text, text);
drop function if exists public.record_site_visit(text, text, text, text, text);
drop function if exists public.record_track_action(text, text, text);
drop function if exists public.record_track_action(text, text, text, text, text, text);
drop function if exists public.record_track_action(text, text, text, text, text, text, text);

create or replace function public.record_site_visit(
  p_visitor_hash text,
  p_ip text default null,
  p_country text default null,
  p_city text default null,
  p_device_info text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_visitor_hash is null
     or length(p_visitor_hash) <> 64
     or p_visitor_hash !~ '^[a-f0-9]+$' then
    raise exception 'Invalid visitor hash';
  end if;

  insert into public.site_visits (
    visitor_hash, ip_address, country, city, device_info, session_start, session_end
  )
  values (
    p_visitor_hash,
    nullif(left(coalesce(p_ip, ''), 64), ''),
    nullif(left(coalesce(p_country, ''), 100), ''),
    nullif(left(coalesce(p_city, ''), 100), ''),
    nullif(left(coalesce(p_device_info, ''), 250), ''),
    now(), now()
  )
  on conflict (visitor_hash, visit_date) do update set
    ip_address = coalesce(excluded.ip_address, public.site_visits.ip_address),
    country = coalesce(excluded.country, public.site_visits.country),
    city = coalesce(excluded.city, public.site_visits.city),
    device_info = coalesce(excluded.device_info, public.site_visits.device_info),
    session_end = now();

  get diagnostics inserted_count = row_count;
  return inserted_count > 0;
end;
$$;

create or replace function public.update_visit_duration(
  p_visitor_hash text,
  p_add_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor_hash is null
     or length(p_visitor_hash) <> 64
     or p_visitor_hash !~ '^[a-f0-9]+$'
     or p_add_seconds is null
     or p_add_seconds <= 0
     or p_add_seconds > 300 then
    return;
  end if;

  update public.site_visits
  set duration_seconds = duration_seconds + p_add_seconds,
      session_end = now()
  where visitor_hash = p_visitor_hash
    and visit_date = current_date;
end;
$$;

create or replace function public.record_track_action(
  p_track_id text,
  p_action_type text,
  p_visitor_hash text,
  p_ip text default null,
  p_country text default null,
  p_city text default null,
  p_device_info text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_track_id is null or length(p_track_id) = 0 or length(p_track_id) > 100 then
    raise exception 'Invalid track ID';
  end if;
  if p_action_type not in ('download', 'lyrics') then
    raise exception 'Invalid action type';
  end if;
  if p_visitor_hash is null
     or length(p_visitor_hash) <> 64
     or p_visitor_hash !~ '^[a-f0-9]+$' then
    raise exception 'Invalid visitor hash';
  end if;

  insert into public.track_actions (
    track_id, action_type, visitor_hash, ip_address, country, city, device_info
  )
  values (
    p_track_id, p_action_type, p_visitor_hash,
    nullif(left(coalesce(p_ip, ''), 64), ''),
    nullif(left(coalesce(p_country, ''), 100), ''),
    nullif(left(coalesce(p_city, ''), 100), ''),
    nullif(left(coalesce(p_device_info, ''), 250), '')
  )
  on conflict (track_id, action_type, visitor_hash, action_date) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count > 0;
end;
$$;

create or replace function public.get_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'visits', (select count(*) from public.site_visits),
    'tracks', coalesce((
      select jsonb_object_agg(
        track_id,
        jsonb_build_object('downloads', downloads, 'lyrics', lyrics)
      )
      from (
        select
          track_id,
          count(*) filter (where action_type = 'download') as downloads,
          count(*) filter (where action_type = 'lyrics') as lyrics
        from public.track_actions
        group by track_id
      ) stats
    ), '{}'::jsonb)
  );
$$;

create or replace function public.log_visit_entry(
  p_session_key text,
  p_visitor_hash text,
  p_ip text,
  p_country text,
  p_city text,
  p_device text,
  p_session_start timestamptz,
  p_duration_seconds integer,
  p_log_line text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session_key is null or length(p_session_key) > 120
     or p_visitor_hash is null or length(p_visitor_hash) <> 64
     or p_visitor_hash !~ '^[a-f0-9]+$' then
    return;
  end if;

  update public.private_visit_logs
  set visitor_hash = p_visitor_hash,
      ip_address = nullif(left(coalesce(p_ip, ''), 64), ''),
      country = nullif(left(coalesce(p_country, ''), 100), ''),
      city = nullif(left(coalesce(p_city, ''), 100), ''),
      device_info = nullif(left(coalesce(p_device, ''), 250), ''),
      session_start = coalesce(session_start, p_session_start, now()),
      session_end = now(),
      duration_seconds = greatest(coalesce(duration_seconds, 0), greatest(0, least(coalesce(p_duration_seconds, 0), 86400))),
      log_line = left(coalesce(p_log_line, ''), 4000),
      updated_at = now()
  where session_key = p_session_key;

  if not found then
    insert into public.private_visit_logs (
      session_key, visitor_hash, ip_address, country, city, device_info,
      session_start, session_end, duration_seconds, log_line
    )
    values (
      p_session_key, p_visitor_hash,
      nullif(left(coalesce(p_ip, ''), 64), ''),
      nullif(left(coalesce(p_country, ''), 100), ''),
      nullif(left(coalesce(p_city, ''), 100), ''),
      nullif(left(coalesce(p_device, ''), 250), ''),
      coalesce(p_session_start, now()), now(),
      greatest(0, least(coalesce(p_duration_seconds, 0), 86400)),
      left(coalesce(p_log_line, ''), 4000)
    );
  end if;
end;
$$;

create or replace function public.log_action_entry(
  p_session_key text,
  p_visitor_hash text,
  p_action_type text,
  p_track_title text,
  p_ip text,
  p_country text,
  p_city text,
  p_device text,
  p_log_line text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session_key is null or length(p_session_key) > 120
     or p_visitor_hash is null or length(p_visitor_hash) <> 64
     or p_visitor_hash !~ '^[a-f0-9]+$'
     or p_action_type not in ('download', 'lyrics') then
    return;
  end if;

  insert into public.private_action_logs (
    session_key, visitor_hash, action_type, track_title,
    ip_address, country, city, device_info, log_line
  )
  values (
    p_session_key, p_visitor_hash, p_action_type,
    left(coalesce(p_track_title, ''), 200),
    nullif(left(coalesce(p_ip, ''), 64), ''),
    nullif(left(coalesce(p_country, ''), 100), ''),
    nullif(left(coalesce(p_city, ''), 100), ''),
    nullif(left(coalesce(p_device, ''), 250), ''),
    left(coalesce(p_log_line, ''), 4000)
  );
end;
$$;

revoke all on function public.record_site_visit(text, text, text, text, text) from public;
revoke all on function public.update_visit_duration(text, integer) from public;
revoke all on function public.record_track_action(text, text, text, text, text, text, text) from public;
revoke all on function public.get_public_stats() from public;
revoke all on function public.log_visit_entry(text, text, text, text, text, text, timestamptz, integer, text) from public;
revoke all on function public.log_action_entry(text, text, text, text, text, text, text, text, text) from public;

grant execute on function public.record_site_visit(text, text, text, text, text) to anon, authenticated;
grant execute on function public.update_visit_duration(text, integer) to anon, authenticated;
grant execute on function public.record_track_action(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
grant execute on function public.log_visit_entry(text, text, text, text, text, text, timestamptz, integer, text) to anon, authenticated;
grant execute on function public.log_action_entry(text, text, text, text, text, text, text, text, text) to anon, authenticated;
