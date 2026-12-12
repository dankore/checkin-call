-- Monthly plans replace credit packs. One credit is now one answered call.
-- Sign-up starts a 30-day free trial with 4 calls (one a week). Texts are free.

-- Plans sold through Stripe subscription payment links.
create or replace function public.is_plan_list(plans jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select jsonb_typeof(plans) = 'array'
     and not exists (
       select 1 from jsonb_array_elements(plans) p
       where jsonb_typeof(p) <> 'object'
          or coalesce(p ->> 'id', '') !~ '^[a-z][a-z0-9_]{0,31}$'
          or coalesce(p ->> 'name', '') = ''
          or coalesce(p ->> 'calls', '') !~ '^[1-9][0-9]{0,5}$'
          or coalesce(p ->> 'price_cents', '') !~ '^[1-9][0-9]{0,6}$'
          or coalesce(p ->> 'url', '') !~ '^(https://buy\.stripe\.com/[A-Za-z0-9_]+)?$'
     );
$$;
grant execute on function public.is_plan_list(jsonb) to authenticated, service_role;

alter table public.billing_settings
  add column if not exists trial_days integer not null default 30
    check (trial_days between 1 and 90),
  add column if not exists plans jsonb not null default '[]'::jsonb;

alter table public.billing_settings drop constraint if exists billing_settings_packs_check;
alter table public.billing_settings drop constraint if exists billing_settings_plans_check;
alter table public.billing_settings
  add constraint billing_settings_plans_check check (public.is_plan_list(plans));

-- Drop the old packs column after copying is unnecessary (test-only site).
alter table public.billing_settings drop column if exists packs;
alter table public.billing_settings drop column if exists credit_price_cents;

update public.billing_settings set
  trial_credits = 4,
  trial_days = 30,
  cost_cents_per_minute = 7,
  max_call_minutes = 4,
  plans = '[
    {"id":"weekly","name":"Weekly","calls":5,"price_cents":199,"price_id":"price_1UlqrSFDZPn2OpH62WXq4hoX","url":"https://buy.stripe.com/cNi14n4Lo5FL5zI9W6d3i0B","link_id":"plink_1UlqrgFDZPn2OpH6YDzdOkpY"},
    {"id":"regular","name":"Regular","calls":14,"price_cents":399,"price_id":"price_1UlqrSFDZPn2OpH6UIOKZ1ti","url":"https://buy.stripe.com/dRm9AT3Hk5FL3rAb0ad3i0C","link_id":"plink_1UlqrhFDZPn2OpH6zneD3jV3"},
    {"id":"daily","name":"Daily","calls":32,"price_cents":599,"price_id":"price_1UlqrTFDZPn2OpH6w29DoEoM","url":"https://buy.stripe.com/14A00j0v84BHaU23xId3i0D","link_id":"plink_1UlqriFDZPn2OpH6TUYtihGe"},
    {"id":"family","name":"Family","calls":65,"price_cents":999,"price_id":"price_1UlqrTFDZPn2OpH6mg5xAX7j","url":"https://buy.stripe.com/14A8wPa5I5FL0foc4ed3i0E","link_id":"plink_1UlqrjFDZPn2OpH6yXFRlAFw"}
  ]'::jsonb;

revoke update on table public.billing_settings from authenticated;
grant update (trial_credits, trial_days, cost_cents_per_minute, max_call_minutes, plans)
  on public.billing_settings to authenticated;

-- Per-account plan and period.
create table if not exists public.account_billing (
  owner_id               text primary key references auth."user" (id) on delete cascade,
  plan_id                text not null default 'none',
  status                 text not null default 'none'
    check (status in ('none', 'trialing', 'active', 'canceled', 'expired', 'past_due')),
  calls_included         integer not null default 0 check (calls_included >= 0),
  period_start           timestamptz,
  period_end             timestamptz,
  stripe_customer_id     text,
  stripe_subscription_id text,
  stripe_price_id        text,
  updated_at             timestamptz not null default now()
);
alter table public.account_billing enable row level security;
grant select on public.account_billing to authenticated;
grant all on public.account_billing to service_role;
drop policy if exists account_billing_read_own on public.account_billing;
create policy account_billing_read_own on public.account_billing for select to authenticated
  using (owner_id = (select auth.uid()));

-- Ledger kinds grow: period = monthly refill, cancel = plan ended.
alter table public.credit_ledger drop constraint if exists credit_ledger_kind_check;
alter table public.credit_ledger add constraint credit_ledger_kind_check
  check (kind in ('trial', 'admin', 'call', 'text', 'purchase', 'period', 'cancel', 'refund', 'dispute'));

-- Texts no longer cost calls.
alter table public.countries drop constraint if exists countries_credits_per_text_check;
alter table public.countries add constraint countries_credits_per_text_check
  check (credits_per_text between 0 and 100);
update public.countries set credits_per_text = 0;

-- One answered call holds or costs one credit, regardless of country.
create or replace function public.call_cap(phone text) returns integer
  language sql stable security definer set search_path = ''
as $$
  select 1;
$$;

-- Whether the owner may place a call right now.
-- Trial end and cancel zero the balance, so remaining calls are enough.
create or replace function public.can_place_call(owner text) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.available_credits(owner) >= 1;
$$;
revoke all on function public.can_place_call(text) from public;
grant execute on function public.can_place_call(text) to service_role;

-- Answered call: always one credit.
create or replace function public.charge_call(target uuid) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  c record;
begin
  select cl.id, cl.owner_id, cl.status, cl.answered_at, cl.ended_at, p.name into c
  from public.calls cl join public.people p on p.id = cl.person_id where cl.id = target;
  if not found or c.answered_at is null or c.status not in ('recorded', 'processing', 'completed') then
    return 0;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, call_id, note)
  values (c.owner_id, -1, 'call', c.id, format('Answered call to %s', c.name))
  on conflict do nothing;
  return case when found then 1 else 0 end;
end;
$$;

-- Set remaining calls for the period (resets unused ones; no rollover).
create or replace function public.set_call_balance(
  owner text, target integer, kind text, note text,
  external_ref text default null, payment_intent text default null, amount_cents integer default null
) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  current integer;
  delta integer;
begin
  if kind not in ('trial', 'period', 'cancel', 'admin', 'purchase', 'refund', 'dispute') then
    raise exception 'bad kind %', kind;
  end if;
  perform 1 from public.credit_balances where owner_id = owner for update;
  current := coalesce((select balance from public.credit_balances where owner_id = owner), 0);
  delta := target - current;
  if delta = 0 then
    if external_ref is not null then
      insert into public.credit_ledger (owner_id, delta, kind, external_ref, payment_intent, amount_cents, note)
      values (owner, 0, kind, external_ref, payment_intent, amount_cents, note)
      on conflict do nothing;
    end if;
    return current;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, external_ref, payment_intent, amount_cents, note)
  values (owner, delta, kind, external_ref, payment_intent, amount_cents, note)
  on conflict do nothing;
  return coalesce((select balance from public.credit_balances where owner_id = owner), 0);
end;
$$;
revoke all on function public.set_call_balance(text, integer, text, text, text, text, integer) from public;
grant execute on function public.set_call_balance(text, integer, text, text, text, text, integer) to service_role;

-- Allow zero-delta rows for idempotent period markers (drop old check, add softer one).
alter table public.credit_ledger drop constraint if exists credit_ledger_delta_check;
alter table public.credit_ledger drop constraint if exists credit_ledger_check;
-- Recreate: delta may be 0 for trial-already-used and period markers.
do $$ begin
  alter table public.credit_ledger add constraint credit_ledger_delta_ok
    check (delta <> 0 or kind in ('trial', 'period', 'cancel'));
exception when duplicate_object then null;
end $$;

create or replace function public.grant_trial(owner text, email text) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  amount integer;
  days integer;
  key text;
  holder text;
begin
  if exists (select 1 from public.credit_ledger where owner_id = owner and kind = 'trial') then
    return 0;
  end if;
  if coalesce(email, '') = '' then
    return 0;
  end if;
  select trial_credits, trial_days into amount, days from public.billing_settings;
  key := public.email_key(email);
  insert into public.trial_claims (email_key, owner_id) values (key, owner) on conflict do nothing;
  select owner_id into holder from public.trial_claims where email_key = key;
  if holder <> owner then
    insert into public.credit_ledger (owner_id, delta, kind, note)
    values (owner, 0, 'trial', 'This email already had a free trial') on conflict do nothing;
    insert into public.account_billing (owner_id, plan_id, status, calls_included, updated_at)
    values (owner, 'none', 'expired', 0, now())
    on conflict (owner_id) do update set plan_id = 'none', status = 'expired', calls_included = 0, updated_at = now();
    return 0;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, note)
  values (owner, amount, 'trial', format('Free trial: %s calls for %s days', amount, days))
  on conflict do nothing;
  if not found then
    return 0;
  end if;
  insert into public.account_billing (
    owner_id, plan_id, status, calls_included, period_start, period_end, updated_at
  ) values (
    owner, 'trial', 'trialing', amount, now(), now() + make_interval(days => days), now()
  )
  on conflict (owner_id) do update set
    plan_id = 'trial', status = 'trialing', calls_included = excluded.calls_included,
    period_start = excluded.period_start, period_end = excluded.period_end,
    stripe_customer_id = null, stripe_subscription_id = null, stripe_price_id = null,
    updated_at = now();
  return amount;
end;
$$;

-- Activate or renew a paid plan for a period.
create or replace function public.activate_plan(
  owner text,
  plan_id text,
  calls integer,
  amount_cents integer,
  period_start timestamptz,
  period_end timestamptz,
  customer_id text,
  subscription_id text,
  price_id text,
  external_ref text,
  payment_intent text default null
) returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  if owner is null then
    insert into public.payments_unmatched (stripe_ref, payment_intent, email, credits, amount_cents, reason)
    values (external_ref, payment_intent, null, calls, amount_cents, 'No account matched the subscription')
    on conflict do nothing;
    return 'unmatched';
  end if;
  if exists (select 1 from public.credit_ledger where kind = 'period' and external_ref = external_ref) then
    return 'duplicate';
  end if;
  begin
    insert into public.account_billing (
      owner_id, plan_id, status, calls_included, period_start, period_end,
      stripe_customer_id, stripe_subscription_id, stripe_price_id, updated_at
    ) values (
      owner, plan_id, 'active', calls, period_start, period_end,
      customer_id, subscription_id, price_id, now()
    )
    on conflict (owner_id) do update set
      plan_id = excluded.plan_id, status = 'active', calls_included = excluded.calls_included,
      period_start = excluded.period_start, period_end = excluded.period_end,
      stripe_customer_id = coalesce(excluded.stripe_customer_id, public.account_billing.stripe_customer_id),
      stripe_subscription_id = coalesce(excluded.stripe_subscription_id, public.account_billing.stripe_subscription_id),
      stripe_price_id = excluded.stripe_price_id, updated_at = now();

    perform public.set_call_balance(
      owner, calls, 'period',
      format('Plan %s: %s answered calls this month', plan_id, calls),
      external_ref, payment_intent, amount_cents
    );
    return 'activated';
  exception when foreign_key_violation then
    insert into public.payments_unmatched (stripe_ref, payment_intent, email, owner_id, credits, amount_cents, reason)
    values (external_ref, payment_intent, null, owner, calls, amount_cents, 'The account no longer exists')
    on conflict do nothing;
    return 'unmatched';
  end;
end;
$$;
revoke all on function public.activate_plan(text, text, integer, integer, timestamptz, timestamptz, text, text, text, text, text) from public;
grant execute on function public.activate_plan(text, text, integer, integer, timestamptz, timestamptz, text, text, text, text, text) to service_role;

create or replace function public.cancel_plan(owner text, subscription_id text, external_ref text) returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.credit_ledger where kind = 'cancel' and external_ref = external_ref) then
    return 'duplicate';
  end if;
  update public.account_billing
  set status = 'canceled', updated_at = now()
  where owner_id = owner
    and (subscription_id is null or stripe_subscription_id = subscription_id or stripe_subscription_id is null);
  perform public.set_call_balance(owner, 0, 'cancel', 'Subscription ended', external_ref, null, null);
  return 'canceled';
end;
$$;
revoke all on function public.cancel_plan(text, text, text) from public;
grant execute on function public.cancel_plan(text, text, text) to service_role;

-- Expire trials whose period ended with no paid plan.
create or replace function public.expire_stale_trials() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer := 0;
  r record;
begin
  for r in
    select owner_id from public.account_billing
    where status = 'trialing' and period_end is not null and period_end <= now()
  loop
    update public.account_billing
    set status = 'expired', updated_at = now()
    where owner_id = r.owner_id;
    perform public.set_call_balance(
      r.owner_id, 0, 'cancel', 'Free trial ended', 'trial-end:' || r.owner_id, null, null
    );
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.expire_stale_trials() from public;
grant execute on function public.expire_stale_trials() to service_role;

create or replace function public.my_credits() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
  b public.account_billing;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into b from public.account_billing where owner_id = uid;
  return jsonb_build_object(
    'balance', coalesce((select balance from public.credit_balances where owner_id = uid), 0),
    'available', public.available_credits(uid),
    'trial_claimed', exists (select 1 from public.credit_ledger where owner_id = uid and kind = 'trial'),
    'plan', case when b.owner_id is null then jsonb_build_object(
        'id', 'none', 'status', 'none', 'calls_included', 0,
        'period_start', null, 'period_end', null
      ) else jsonb_build_object(
        'id', b.plan_id, 'status', b.status, 'calls_included', b.calls_included,
        'period_start', b.period_start, 'period_end', b.period_end
      ) end,
    'can_call', public.can_place_call(uid),
    'settings', (select jsonb_build_object(
        'trial_credits', s.trial_credits,
        'trial_days', s.trial_days,
        'max_call_minutes', s.max_call_minutes,
        'cost_cents_per_minute', s.cost_cents_per_minute,
        'plans', s.plans
      ) from public.billing_settings s),
    'history', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select id, delta, kind, note, amount_cents, created_at from public.credit_ledger
        where owner_id = uid order by created_at desc limit 100) x)
  );
end;
$$;

-- Texts are free: never block on credits, never charge.
create or replace function public.charge_text(owner text, segments integer, note text) returns integer
  language sql security definer set search_path = ''
as $$
  select 0;
$$;
revoke all on function public.charge_text(text, integer, text) from public;
grant execute on function public.charge_text(text, integer, text) to service_role;

create or replace function public.start_text_verification(phone text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
  place public.countries;
  code text := lpad((floor(random() * 1000000))::integer::text, 6, '0');
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into place from public.countries where id = public.country_of(phone);
  if not coalesce(place.texting, false) then
    raise exception 'texts are not available for that country yet' using errcode = 'P0001', hint = 'texts_off';
  end if;
  if (select count(*) from public.text_outbox o where o.owner_id = uid and o.created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.text_outbox o where o.phone = start_text_verification.phone
         and o.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many codes today, try again tomorrow' using errcode = 'P0001', hint = 'texts_rate';
  end if;
  insert into public.text_settings (owner_id, phone, verified_at, mode, code_hash, code_expires_at, code_tries, opted_out_at)
  values (uid, phone, null, 'off', md5(code || uid), now() + interval '10 minutes', 0, null)
  on conflict (owner_id) do update set
    phone = excluded.phone, verified_at = null, mode = 'off', code_hash = excluded.code_hash,
    code_expires_at = excluded.code_expires_at, code_tries = 0, opted_out_at = null, updated_at = now();
  insert into public.text_outbox (owner_id, phone, body)
  values (uid, phone, 'Your CheckIn Call code is ' || code || '. It expires in 10 minutes. Reply STOP to opt out.');
end;
$$;
revoke all on function public.start_text_verification(text) from public;
grant execute on function public.start_text_verification(text) to authenticated;

create or replace function public.admin_billing() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.billing_settings s),
    'countries', (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) from public.countries c),
    'subscribers', (select count(*) from public.account_billing where status = 'active'),
    'trialing', (select count(*) from public.account_billing where status = 'trialing'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.credit_ledger
      where kind in ('period', 'purchase') and amount_cents is not null and amount_cents > 0),
    'calls_used', (select coalesce(-sum(delta), 0) from public.credit_ledger where kind = 'call'),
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

-- Keep record_payment for settling unmatched one-offs from the admin UI.
create or replace function public.record_payment(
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
            format('Added %s calls', credits)) on conflict do nothing;
    return case when found then 'credited' else 'duplicate' end;
  exception when foreign_key_violation then
    insert into public.payments_unmatched (stripe_ref, payment_intent, email, owner_id, credits, amount_cents, reason)
    values (session_ref, intent, email, owner, credits, amount_cents, 'The account no longer exists') on conflict do nothing;
    return 'unmatched';
  end;
end;
$$;
