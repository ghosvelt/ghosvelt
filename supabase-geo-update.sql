-- GHOSVELT EXTENDED VISITOR ANALYTICS (Country, City, IP, Session Start/End, Duration)

alter table public.site_visits
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists session_start timestamptz not null default now(),
  add column if not exists session_end timestamptz not null default now(),
  add column if not exists duration_seconds integer not null default 0;

alter table public.track_actions
  add column if not exists ip_address text,
  add column if not exists country text,
  add column if not exists city text;

create or replace function public.record_site_visit(
  p_visitor_hash text,
  p_ip text default null,
  p_country text default null,
  p_city text default null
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
    visitor_hash, ip_address, country, city, session_start, session_end
  )
  values (
    p_visitor_hash,
    left(coalesce(p_ip, ''), 64),
    left(coalesce(p_country, ''), 100),
    left(coalesce(p_city, ''), 100),
    now(),
    now()
  )
  on conflict (visitor_hash, visit_date) do update set
    ip_address = coalesce(nullif(excluded.ip_address, ''), public.site_visits.ip_address),
    country = coalesce(nullif(excluded.country, ''), public.site_visits.country),
    city = coalesce(nullif(excluded.city, ''), public.site_visits.city),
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
     or p_visitor_hash !~ '^[a-f0-9]+$' then
    return;
  end if;

  if p_add_seconds is null or p_add_seconds <= 0 or p_add_seconds > 300 then
    return;
  end if;

  update public.site_visits
  set
    duration_seconds = duration_seconds + p_add_seconds,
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
  p_city text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_track_id is null or length(p_track_id) > 100 then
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
    track_id, action_type, visitor_hash, ip_address, country, city
  )
  values (
    p_track_id,
    p_action_type,
    p_visitor_hash,
    left(coalesce(p_ip, ''), 64),
    left(coalesce(p_country, ''), 100),
    left(coalesce(p_city, ''), 100)
  )
  on conflict (
    track_id, action_type, visitor_hash, action_date
  ) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count > 0;
end;
$$;

revoke all on function public.record_site_visit(text, text, text, text) from public;
revoke all on function public.update_visit_duration(text, integer) from public;
revoke all on function public.record_track_action(text, text, text, text, text, text) from public;

grant execute on function public.record_site_visit(text, text, text, text) to anon, authenticated;
grant execute on function public.update_visit_duration(text, integer) to anon, authenticated;
grant execute on function public.record_track_action(text, text, text, text, text, text) to anon, authenticated;
