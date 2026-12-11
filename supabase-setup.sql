-- GHOSVELT STATS DATABASE (базовая установка)
-- После выполнения обязательно запустите supabase-geo-update.sql для геоданных, device_info и приватных логов.

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visitor_hash text not null,
  visit_date date not null default current_date,
  created_at timestamptz not null default now(),
  unique (visitor_hash, visit_date)
);

create table if not exists public.track_actions (
  id bigint generated always as identity primary key,
  track_id text not null,
  action_type text not null
    check (action_type in ('download', 'lyrics')),
  visitor_hash text not null,
  action_date date not null default current_date,
  created_at timestamptz not null default now(),
  unique (track_id, action_type, visitor_hash, action_date)
);

alter table public.site_visits enable row level security;
alter table public.track_actions enable row level security;

revoke all on public.site_visits from anon, authenticated;
revoke all on public.track_actions from anon, authenticated;

create or replace function public.record_site_visit(
  p_visitor_hash text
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

  insert into public.site_visits (visitor_hash)
  values (p_visitor_hash)
  on conflict (visitor_hash, visit_date) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count > 0;
end;
$$;

create or replace function public.record_track_action(
  p_track_id text,
  p_action_type text,
  p_visitor_hash text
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
    track_id, action_type, visitor_hash
  )
  values (
    p_track_id, p_action_type, p_visitor_hash
  )
  on conflict (
    track_id, action_type, visitor_hash, action_date
  ) do nothing;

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
    'visits',
    (select count(*) from public.site_visits),
    'tracks',
    coalesce((
      select jsonb_object_agg(
        track_id,
        jsonb_build_object(
          'downloads', downloads,
          'lyrics', lyrics
        )
      )
      from (
        select
          track_id,
          count(*) filter (
            where action_type = 'download'
          ) as downloads,
          count(*) filter (
            where action_type = 'lyrics'
          ) as lyrics
        from public.track_actions
        group by track_id
      ) stats
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.record_site_visit(text) from public;
revoke all on function public.record_track_action(text, text, text) from public;
revoke all on function public.get_public_stats() from public;

grant execute on function public.record_site_visit(text) to anon, authenticated;
grant execute on function public.record_track_action(text, text, text) to anon, authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
