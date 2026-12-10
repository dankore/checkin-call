-- Hardening: trials only for verified emails, inputs the worker and emails can rely on,
-- and no dodging a charge by deleting a person or changing their number mid-call.

-- Free trial only once the email is verified (email code and Google always are; a password
-- sign-up with a made-up address is not). The worker's sweep grants it later if verification
-- happens after this token was issued.
create or replace function public.claim_trial() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  email text;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not (coalesce((claims ->> 'email_verified')::boolean, false)
          or coalesce((select a.email_verified from public.accounts a where a.user_id = uid), false)) then
    return 0;
  end if;
  email := coalesce(nullif(claims ->> 'email', ''), (select a.email from public.accounts a where a.user_id = uid));
  return public.grant_trial(uid, email);
end;
$$;

create or replace function public.grant_missing_trials() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  a record;
  n integer := 0;
begin
  for a in
    select ac.user_id, ac.email from public.accounts ac
    where ac.email_verified
      and not exists (select 1 from public.credit_ledger l where l.owner_id = ac.user_id and l.kind = 'trial')
    limit 200
  loop
    begin
      perform public.grant_trial(a.user_id, a.email);
      n := n + 1;
    exception when foreign_key_violation then
      null;
    end;
  end loop;
  return n;
end;
$$;

-- Region/City zones the worker's Intl can schedule in. An unknown zone used to throw in the worker.
create function public.is_time_zone(tz text) returns boolean
  language sql stable set search_path = ''
as $$
  select tz ~ '^[A-Z][A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2}$'
     and tz !~ '^(posix|right|Etc|SystemV)/'
     and exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- Short text that ends up in emails to alert recipients: one line, no links.
create function public.is_plain_text(t text, max_len integer) returns boolean
  language sql immutable set search_path = ''
as $$
  select char_length(btrim(t)) between 1 and max_len
     and t !~ '[[:cntrl:]]'
     and t !~* '(://|www\.|@|[a-z0-9-]{2,}\.[a-z]{2,})';
$$;

create function public.is_question_list(q jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select jsonb_typeof(q) = 'array'
     and jsonb_array_length(q) between 1 and 5
     and not exists (
       select 1 from jsonb_array_elements(q) e
       where jsonb_typeof(e) <> 'string' or not public.is_plain_text(e #>> '{}', 200)
     );
$$;

create function public.is_email_list(e text[]) returns boolean
  language sql immutable set search_path = ''
as $$
  select cardinality(e) between 1 and 3
     and cardinality(e) = (select count(distinct lower(x)) from unnest(e) x)
     and not exists (
       select 1 from unnest(e) x
       where char_length(x) > 254 or x !~ '^[^@[:space:]<>,;"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$'
     );
$$;

grant execute on function public.is_time_zone(text), public.is_plain_text(text, integer),
  public.is_question_list(jsonb), public.is_email_list(text[]) to authenticated, service_role;

alter table public.people drop constraint if exists people_name_check;
alter table public.people drop constraint if exists people_from_name_check;
alter table public.people drop constraint if exists people_questions_check;
alter table public.people drop constraint if exists people_timezone_check;
alter table public.people drop constraint if exists people_alert_emails_check;
alter table public.people drop constraint if exists people_phone_check;

alter table public.people
  add constraint people_name_check check (public.is_plain_text(name, 60)),
  add constraint people_from_name_check check (public.is_plain_text(from_name, 60)),
  add constraint people_questions_check check (public.is_question_list(questions)),
  add constraint people_timezone_check check (public.is_time_zone(timezone)),
  add constraint people_alert_emails_check check (public.is_email_list(alert_emails)),
  -- US and Canada only on +1 (not Caribbean area codes or 900/976 premium lines),
  -- UK geographic, 03 and mobile (not 09 premium, 08 revenue share or 070 personal numbers), Nigerian mobiles.
  add constraint people_phone_check check (phone ~ (
    '^\+(1(?!(242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876|900|976))'
    || '[2-9][0-9]{2}[2-9][0-9]{6}'
    || '|44(1[0-9]{8,9}|[23][0-9]{9}|7[1-57-9][0-9]{8})'
    || '|234[789][01][0-9]{8})$'));

-- Pack links are opened by every customer, so they can only be Stripe payment links.
create function public.is_pack_list(packs jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select jsonb_typeof(packs) = 'array'
     and not exists (
       select 1 from jsonb_array_elements(packs) p
       where jsonb_typeof(p) <> 'object'
          or coalesce(p ->> 'url', '') !~ '^(https://buy\.stripe\.com/[A-Za-z0-9_]+)?$'
          or coalesce(p ->> 'credits', '') !~ '^[1-9][0-9]{0,5}$'
          or coalesce(p ->> 'price_cents', '') !~ '^[1-9][0-9]{0,6}$'
     );
$$;
grant execute on function public.is_pack_list(jsonb) to authenticated, service_role;

alter table public.billing_settings drop constraint if exists billing_settings_packs_check;
alter table public.billing_settings add constraint billing_settings_packs_check check (public.is_pack_list(packs));

-- A call being dialed or in progress is charged when it ends, by phone number and person.
-- Owners can't delete the person or switch the number to a cheaper country until then.
create function public.people_guard_live_call() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (tg_op = 'DELETE' or new.phone is distinct from old.phone)
     and exists (select 1 from public.calls c where c.person_id = old.id and c.status in ('dialing', 'in_progress')) then
    raise exception 'a call to this person is in progress' using errcode = 'P0001', hint = 'live_call';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger people_guard_live_call before update or delete on public.people
  for each row execute function public.people_guard_live_call();
