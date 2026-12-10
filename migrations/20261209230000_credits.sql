-- Credits: a trial on sign-up, answered calls paid per minute, packs bought through Stripe.
-- Every change to a balance is a row in credit_ledger; credit_balances is a cache of its sums.

alter table public.countries
  add column credits_per_minute integer not null default 1 check (credits_per_minute between 1 and 100);
update public.countries set credits_per_minute = 8 where id = 'NG';

create function public.country_of(phone text) returns text
  language sql immutable set search_path = ''
as $$
  select case when phone like '+234%' then 'NG' when phone like '+44%' then 'GB' else 'US' end;
$$;

-- One row of prices and limits, read by everyone, changed by admins.
create table public.billing_settings (
  id                    boolean primary key default true check (id),
  trial_credits         integer not null default 10 check (trial_credits between 0 and 1000),
  cost_cents_per_minute numeric(6, 2) not null default 6 check (cost_cents_per_minute >= 0),
  credit_price_cents    integer not null default 20 check (credit_price_cents between 1 and 10000),
  max_call_minutes      integer not null default 5 check (max_call_minutes between 1 and 30),
  packs                 jsonb not null default '[]'::jsonb check (jsonb_typeof(packs) = 'array'),
  updated_at            timestamptz not null default now(),
  updated_by            text
);
insert into public.billing_settings (packs) values ('[
  {"id": "p25", "credits": 25, "price_cents": 500, "url": "https://buy.stripe.com/9B63cv0v89W1gem7NYd3i0y", "link_id": "plink_1UkvO6FDZPn2OpH68Ytwx5cH"},
  {"id": "p50", "credits": 50, "price_cents": 1000, "url": "https://buy.stripe.com/aFa4gzelY3xDe6e3xId3i0z", "link_id": "plink_1UkvODFDZPn2OpH6WmYiLtIF"},
  {"id": "p125", "credits": 125, "price_cents": 2500, "url": "https://buy.stripe.com/dRm7sL5Psd8dbY66JUd3i0A", "link_id": "plink_1UkvOEFDZPn2OpH6775CHICk"}
]');
alter table public.billing_settings enable row level security;
grant select on public.billing_settings to anon, authenticated;
grant update (trial_credits, cost_cents_per_minute, credit_price_cents, max_call_minutes, packs)
  on public.billing_settings to authenticated;
grant all on public.billing_settings to service_role;
create policy billing_settings_read on public.billing_settings for select to anon, authenticated using (true);
create policy billing_settings_admin on public.billing_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create function public.billing_settings_before_update() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger billing_settings_before_update before update on public.billing_settings
  for each row execute function public.billing_settings_before_update();

create table public.credit_ledger (
  id             bigint generated always as identity primary key,
  owner_id       text not null references auth."user" (id) on delete cascade,
  delta          integer not null,
  kind           text not null check (kind in ('trial', 'admin', 'call', 'purchase', 'refund', 'dispute')),
  call_id        uuid references public.calls (id) on delete set null,
  external_ref   text,
  payment_intent text,
  amount_cents   integer,
  note           text not null default '' check (char_length(note) <= 300),
  created_by     text,
  created_at     timestamptz not null default now(),
  check (delta <> 0 or kind = 'trial')
);
create unique index credit_ledger_trial_once on public.credit_ledger (owner_id) where kind = 'trial';
create unique index credit_ledger_call_once on public.credit_ledger (call_id) where kind = 'call';
create unique index credit_ledger_ref_once on public.credit_ledger (kind, external_ref) where external_ref is not null;
create index credit_ledger_owner_idx on public.credit_ledger (owner_id, created_at desc);
create index credit_ledger_intent_idx on public.credit_ledger (payment_intent) where payment_intent is not null;
alter table public.credit_ledger enable row level security;
grant select on public.credit_ledger to authenticated;
grant all on public.credit_ledger to service_role;
create policy credit_ledger_read_own on public.credit_ledger for select to authenticated
  using (owner_id = (select auth.uid()));

create table public.credit_balances (
  owner_id   text primary key references auth."user" (id) on delete cascade,
  balance    integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.credit_balances enable row level security;
grant select on public.credit_balances to authenticated;
grant all on public.credit_balances to service_role;
create policy credit_balances_read_own on public.credit_balances for select to authenticated
  using (owner_id = (select auth.uid()));

create function public.credit_ledger_after_insert() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.credit_balances (owner_id, balance) values (new.owner_id, new.delta)
  on conflict (owner_id) do update
    set balance = public.credit_balances.balance + excluded.balance, updated_at = now();
  return null;
end;
$$;
create trigger credit_ledger_after_insert after insert on public.credit_ledger
  for each row execute function public.credit_ledger_after_insert();

-- Emails that already had a trial, kept after an account is deleted so a new sign-up can't claim it again.
create table public.trial_claims (
  email_key  text primary key,
  owner_id   text not null,
  claimed_at timestamptz not null default now()
);
alter table public.trial_claims enable row level security;
grant all on public.trial_claims to service_role;

-- Paid checkouts that couldn't be matched to an account.
create table public.payments_unmatched (
  id             bigint generated always as identity primary key,
  stripe_ref     text not null unique,
  payment_intent text,
  email          text,
  owner_id       text,
  credits        integer,
  amount_cents   integer,
  reason         text not null,
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz
);
alter table public.payments_unmatched enable row level security;
grant all on public.payments_unmatched to service_role;

-- Same person, same key: lowercase, no +tag, and no dots for Gmail.
create function public.email_key(email text) returns text
  language sql immutable set search_path = ''
as $$
  select md5(case when d in ('gmail.com', 'googlemail.com')
                  then replace(split_part(l, '+', 1), '.', '') || '@gmail.com'
                  else split_part(l, '+', 1) || '@' || d end)
  from (select split_part(lower(trim(email)), '@', 1) as l, split_part(lower(trim(email)), '@', 2) as d) x;
$$;

-- Gives an account its trial once. An email that already had a trial gets a zero-credit trial row.
create function public.grant_trial(owner text, email text) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  amount integer;
  key text;
  holder text;
begin
  if exists (select 1 from public.credit_ledger where owner_id = owner and kind = 'trial') then
    return 0;
  end if;
  if coalesce(email, '') = '' then
    return 0;
  end if;
  select trial_credits into amount from public.billing_settings;
  key := public.email_key(email);
  insert into public.trial_claims (email_key, owner_id) values (key, owner) on conflict do nothing;
  select owner_id into holder from public.trial_claims where email_key = key;
  if holder <> owner then
    insert into public.credit_ledger (owner_id, delta, kind, note)
    values (owner, 0, 'trial', 'This email already had a free trial') on conflict do nothing;
    return 0;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, note)
  values (owner, amount, 'trial', 'Free trial') on conflict do nothing;
  return case when found then amount else 0 end;
end;
$$;
revoke all on function public.grant_trial(text, text) from public;
grant execute on function public.grant_trial(text, text) to service_role;

create function public.claim_trial() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
  email text;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  email := coalesce(
    nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'email', ''),
    (select a.email from public.accounts a where a.user_id = uid)
  );
  return public.grant_trial(uid, email);
end;
$$;
revoke all on function public.claim_trial() from public;
grant execute on function public.claim_trial() to authenticated;

-- Credits a call can cost at most, at the rate for its number.
create function public.call_cap(phone text) returns integer
  language sql stable security definer set search_path = ''
as $$
  select (select max_call_minutes from public.billing_settings)
       * coalesce((select credits_per_minute from public.countries where id = public.country_of(phone)), 1);
$$;
revoke all on function public.call_cap(text) from public;
grant execute on function public.call_cap(text) to authenticated, service_role;

-- The balance less what calls ringing or in progress may still cost.
create function public.available_credits(owner text) returns integer
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select balance from public.credit_balances where owner_id = owner), 0)
       - coalesce((select sum(public.call_cap(p.phone))::integer
                   from public.calls c join public.people p on p.id = c.person_id
                   where c.owner_id = owner and c.status in ('dialing', 'in_progress')), 0);
$$;
revoke all on function public.available_credits(text) from public;
grant execute on function public.available_credits(text) to service_role;

-- Charges an answered call once: minutes rounded up, at the number's rate, capped.
create function public.charge_call(target uuid) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  rate integer;
  minutes integer;
  cost integer;
begin
  select cl.id, cl.owner_id, cl.status, cl.answered_at, cl.ended_at, p.name, p.phone into c
  from public.calls cl join public.people p on p.id = cl.person_id where cl.id = target;
  if not found or c.answered_at is null or c.status not in ('recorded', 'processing', 'completed') then
    return 0;
  end if;
  rate := coalesce((select credits_per_minute from public.countries where id = public.country_of(c.phone)), 1);
  minutes := greatest(1, ceil(extract(epoch from (coalesce(c.ended_at, now()) - c.answered_at)) / 60.0)::integer);
  minutes := least(minutes, (select max_call_minutes from public.billing_settings));
  cost := minutes * rate;
  insert into public.credit_ledger (owner_id, delta, kind, call_id, note)
  values (c.owner_id, -cost, 'call', c.id,
          format('Call to %s, %s min', c.name, minutes)) on conflict do nothing;
  return case when found then cost else 0 end;
end;
$$;
revoke all on function public.charge_call(uuid) from public;
grant execute on function public.charge_call(uuid) to service_role;

create function public.my_credits() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'balance', coalesce((select balance from public.credit_balances where owner_id = uid), 0),
    'available', public.available_credits(uid),
    'trial_claimed', exists (select 1 from public.credit_ledger where owner_id = uid and kind = 'trial'),
    'settings', (select jsonb_build_object(
        'trial_credits', s.trial_credits, 'credit_price_cents', s.credit_price_cents,
        'max_call_minutes', s.max_call_minutes,
        'packs', (select coalesce(jsonb_agg(jsonb_build_object('id', p ->> 'id', 'credits', (p ->> 'credits')::int,
                    'price_cents', (p ->> 'price_cents')::int, 'url', p ->> 'url')), '[]'::jsonb)
                  from jsonb_array_elements(s.packs) p))
      from public.billing_settings s),
    'history', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select id, delta, kind, note, amount_cents, created_at from public.credit_ledger
        where owner_id = uid order by created_at desc limit 100) x)
  );
end;
$$;
revoke all on function public.my_credits() from public;
grant execute on function public.my_credits() to authenticated;

create function public.admin_adjust_credits(target text, delta integer, note text) returns integer
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if delta = 0 or abs(delta) > 100000 then
    raise exception 'credits must be between -100000 and 100000, not 0' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(note, ''))) = 0 then
    raise exception 'add a note saying why' using errcode = '22023';
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, note, created_by)
  values (target, delta, 'admin', trim(note), auth.uid());
  return (select balance from public.credit_balances where owner_id = target);
end;
$$;
revoke all on function public.admin_adjust_credits(text, integer, text) from public;
grant execute on function public.admin_adjust_credits(text, integer, text) to authenticated;

-- A paid checkout. Unknown or deleted accounts go to payments_unmatched.
create function public.record_payment(
  session_ref text, owner text, email text, credits integer, amount_cents integer, intent text
) returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  if owner is null then
    insert into public.payments_unmatched (stripe_ref, payment_intent, email, credits, amount_cents, reason)
    values (session_ref, intent, email, credits, amount_cents, 'No account matched the payment') on conflict do nothing;
    return 'unmatched';
  end if;
  begin
    insert into public.credit_ledger (owner_id, delta, kind, external_ref, payment_intent, amount_cents, note)
    values (owner, credits, 'purchase', session_ref, intent, amount_cents,
            format('Bought %s credits', credits)) on conflict do nothing;
    return case when found then 'credited' else 'duplicate' end;
  exception when foreign_key_violation then
    insert into public.payments_unmatched (stripe_ref, payment_intent, email, owner_id, credits, amount_cents, reason)
    values (session_ref, intent, email, owner, credits, amount_cents, 'The account no longer exists') on conflict do nothing;
    return 'unmatched';
  end;
end;
$$;
revoke all on function public.record_payment(text, text, text, integer, integer, text) from public;
grant execute on function public.record_payment(text, text, text, integer, integer, text) to service_role;

-- A refund (refunded_cents so far) or a dispute (whole purchase) takes back credits in proportion.
create function public.record_reversal(reversal text, ref text, intent text, refunded_cents integer) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  purchase record;
  target integer;
  taken integer;
  remove integer;
begin
  if reversal not in ('refund', 'dispute') then
    raise exception 'unknown reversal %', reversal;
  end if;
  select owner_id, delta, amount_cents into purchase from public.credit_ledger
  where payment_intent = intent and credit_ledger.kind = 'purchase' limit 1;
  if not found then
    return 0;
  end if;
  target := case when reversal = 'dispute' or purchase.amount_cents is null or purchase.amount_cents = 0
                 then purchase.delta
                 else least(purchase.delta, round(purchase.delta::numeric * refunded_cents / purchase.amount_cents)::integer) end;
  select coalesce(-sum(delta), 0) into taken from public.credit_ledger
  where payment_intent = intent and credit_ledger.kind in ('refund', 'dispute');
  remove := target - taken;
  if remove <= 0 then
    return 0;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, external_ref, payment_intent, note)
  values (purchase.owner_id, -remove, reversal, ref, intent,
          case when reversal = 'refund' then format('Refund, %s credits taken back', remove)
               else format('Card dispute, %s credits taken back', remove) end)
  on conflict do nothing;
  return case when found then remove else 0 end;
end;
$$;
revoke all on function public.record_reversal(text, text, text, integer) from public;
grant execute on function public.record_reversal(text, text, text, integer) to service_role;

create function public.admin_billing() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.billing_settings s),
    'countries', (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) from public.countries c),
    'sold', (select coalesce(sum(delta), 0) from public.credit_ledger where kind = 'purchase'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.credit_ledger where kind = 'purchase'),
    'reversed', (select coalesce(-sum(delta), 0) from public.credit_ledger where kind in ('refund', 'dispute')),
    'given', (select coalesce(sum(delta), 0) from public.credit_ledger where kind in ('trial', 'admin') and delta > 0),
    'used', (select coalesce(-sum(delta), 0) from public.credit_ledger where kind = 'call'),
    'used_minutes', (select coalesce(sum(least(
        greatest(1, ceil(extract(epoch from (c.ended_at - c.answered_at)) / 60.0)),
        (select max_call_minutes from public.billing_settings))), 0)
      from public.credit_ledger l join public.calls c on c.id = l.call_id
      where l.kind = 'call' and c.ended_at is not null),
    'outstanding', (select coalesce(sum(balance), 0) from public.credit_balances where balance > 0),
    'unmatched', (select coalesce(jsonb_agg(to_jsonb(u) order by u.created_at desc), '[]'::jsonb)
        from public.payments_unmatched u where u.resolved_at is null)
  );
end;
$$;
revoke all on function public.admin_billing() from public;
grant execute on function public.admin_billing() to authenticated;

grant update (credits_per_minute) on public.countries to authenticated;

-- Admin views gain each account's credits.
create or replace function public.admin_accounts() returns jsonb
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
        coalesce((select b.balance from public.credit_balances b where b.owner_id = ids.user_id), 0) as credits,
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

create or replace function public.admin_account(target text) returns jsonb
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
    'credits', coalesce((select balance from public.credit_balances where owner_id = target), 0),
    'ledger', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select id, delta, kind, note, amount_cents, created_by, created_at from public.credit_ledger
        where owner_id = target order by created_at desc limit 100) x),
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

-- Credits now limit real use, so the counts only guard against abuse.
create or replace function public.people_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and (select count(*) from public.people p where p.owner_id = new.owner_id) >= 100 then
    raise exception 'limit reached: 100 people per account' using errcode = 'P0001', hint = 'people_cap';
  end if;
  return new;
end $$;

create or replace function public.calls_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if not exists (select 1 from public.people p where p.id = new.person_id and p.owner_id = new.owner_id) then
      raise exception 'not your person' using errcode = '42501';
    end if;
    if (select count(*) from public.calls c
         where c.owner_id = new.owner_id and c.reason = 'manual'
           and c.created_at > now() - interval '1 day') >= 20 then
      raise exception 'limit reached: 20 test calls a day' using errcode = 'P0001', hint = 'calls_cap';
    end if;
  end if;
  return new;
end $$;
