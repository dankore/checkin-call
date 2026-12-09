-- Admins and the countries they can switch on for calling.

create table public.admins (
  user_id    text primary key references auth."user" (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
grant select on public.admins to authenticated;
grant all on public.admins to service_role;
create policy admins_read_self on public.admins for select to authenticated
  using (user_id = (select auth.uid()));

create function public.is_admin() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

create table public.countries (
  id         text primary key check (id ~ '^[A-Z]{2}$'),
  name       text not null check (char_length(name) between 2 and 60),
  callable   boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.countries (id, name, callable) values
  ('US', 'United States or Canada', true),
  ('GB', 'United Kingdom', true),
  ('NG', 'Nigeria', false);

alter table public.countries enable row level security;
grant select on public.countries to anon, authenticated;
grant update (callable) on public.countries to authenticated;
grant all on public.countries to service_role;
create policy countries_read on public.countries for select to anon, authenticated using (true);
create policy countries_admin_update on public.countries for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create function public.countries_before_update() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger countries_before_update before update on public.countries
  for each row execute function public.countries_before_update();

-- What the admin page shows: counts and call metadata, never names, numbers or answers.
create function public.admin_overview() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'accounts', (select count(distinct owner_id) from public.people),
    'people', (select count(*) from public.people),
    'active_people', (select count(*) from public.people where active),
    'declined', (select count(*) from public.people where consent_status = 'declined'),
    'calls_24h', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status, count(*) n from public.calls where created_at > now() - interval '24 hours' group by status) s),
    'calls_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status, count(*) n from public.calls where created_at > now() - interval '30 days' group by status) s),
    'minutes_30d', (select coalesce(round(sum(extract(epoch from (ended_at - answered_at))) / 60.0, 1), 0)
        from public.calls where answered_at is not null and ended_at is not null and created_at > now() - interval '30 days'),
    'urgent_30d', (select count(*) from public.alerts where level = 'urgent' and created_at > now() - interval '30 days'),
    'recent', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
        select c.id, c.status, c.reason, c.attempt, c.created_at, c.answered_at, c.ended_at, c.mood, c.concern, c.error,
               case when p.phone like '+234%' then 'NG' when p.phone like '+44%' then 'GB' else 'US' end as country
        from public.calls c join public.people p on p.id = c.person_id
        order by c.created_at desc limit 25) r)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_overview() from public;
grant execute on function public.admin_overview() to authenticated;
