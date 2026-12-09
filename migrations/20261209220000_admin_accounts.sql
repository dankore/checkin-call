-- Admins can list every account and open one to help its owner.
-- auth."user" isn't readable from here, so the worker copies each account into public.accounts.

create table public.accounts (
  user_id        text primary key,
  email          text not null,
  name           text,
  image          text,
  email_verified boolean not null default false,
  banned         boolean not null default false,
  created_at     timestamptz,
  synced_at      timestamptz not null default now()
);
alter table public.accounts enable row level security;
grant all on public.accounts to service_role;

-- Every time an admin opens an account, so access stays accountable.
create table public.admin_views (
  id         bigint generated always as identity primary key,
  admin_id   text not null,
  account_id text not null,
  viewed_at  timestamptz not null default now()
);
alter table public.admin_views enable row level security;
grant all on public.admin_views to service_role;

create function public.admin_accounts() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc nulls last), '[]'::jsonb)
    from (
      select ids.user_id as id, a.email, a.name, a.image, a.created_at, coalesce(a.banned, false) as banned,
        exists (select 1 from public.admins ad where ad.user_id = ids.user_id) as admin,
        (select count(*) from public.people p where p.owner_id = ids.user_id) as people,
        (select count(*) from public.people p where p.owner_id = ids.user_id and p.active) as active_people,
        (select count(*) from public.calls c
          where c.owner_id = ids.user_id and c.created_at > now() - interval '30 days') as calls_30d,
        (select max(c.created_at) from public.calls c where c.owner_id = ids.user_id) as last_call_at,
        (select count(*) from public.alerts l
          where l.owner_id = ids.user_id and l.level = 'urgent' and l.created_at > now() - interval '30 days') as urgent_30d
      from (select user_id from public.accounts union select owner_id from public.people) ids
      left join public.accounts a on a.user_id = ids.user_id
    ) r
  );
end;
$$;
revoke all on function public.admin_accounts() from public;
grant execute on function public.admin_accounts() to authenticated;

create function public.admin_account(target text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  insert into public.admin_views (admin_id, account_id) values (auth.uid(), target);
  select jsonb_build_object(
    'id', target,
    'account', (select to_jsonb(a) from public.accounts a where a.user_id = target),
    'admin', exists (select 1 from public.admins where user_id = target),
    'people', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at), '[]'::jsonb)
        from public.people p where p.owner_id = target),
    'calls', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select c.*, p.name as person_name from public.calls c join public.people p on p.id = c.person_id
        where c.owner_id = target order by c.created_at desc limit 100) x),
    'alerts', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select l.*, p.name as person_name from public.alerts l join public.people p on p.id = l.person_id
        where l.owner_id = target order by l.created_at desc limit 50) x)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_account(text) from public;
grant execute on function public.admin_account(text) to authenticated;

-- The overview's latest calls now say whose account each call belongs to.
create or replace function public.admin_overview() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'accounts', (select count(*) from (select user_id from public.accounts union select owner_id from public.people) ids),
    'accounts_in_use', (select count(distinct owner_id) from public.people),
    'signups_7d', (select count(*) from public.accounts where created_at > now() - interval '7 days'),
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
        select c.id, c.owner_id, a.email as owner_email, c.status, c.reason, c.attempt, c.created_at, c.answered_at,
               c.ended_at, c.mood, c.concern, c.error,
               case when p.phone like '+234%' then 'NG' when p.phone like '+44%' then 'GB' else 'US' end as country
        from public.calls c
        join public.people p on p.id = c.person_id
        left join public.accounts a on a.user_id = c.owner_id
        order by c.created_at desc limit 25) r)
  ) into result;
  return result;
end;
$$;
