-- Text alerts: the account holder can also get alerts and summaries by text (WhatsApp in Nigeria),
-- paid per message from credits. Off per country until the sending number is registered.

alter table public.countries
  add column texting boolean not null default false,
  add column credits_per_text integer not null default 1 check (credits_per_text between 1 and 100),
  add column text_channel text not null default 'sms' check (text_channel in ('sms', 'whatsapp'));
update public.countries set text_channel = 'whatsapp' where id = 'NG';
grant update (texting, credits_per_text) on public.countries to authenticated;

alter table public.credit_ledger drop constraint if exists credit_ledger_kind_check;
alter table public.credit_ledger add constraint credit_ledger_kind_check
  check (kind in ('trial', 'admin', 'call', 'text', 'purchase', 'refund', 'dispute'));

-- One verified mobile per account; only the account holder's own number, confirmed by a code.
create table public.text_settings (
  owner_id        text primary key references auth."user" (id) on delete cascade,
  phone           text not null,
  verified_at     timestamptz,
  mode            text not null default 'off' check (mode in ('off', 'alerts', 'all')),
  code_hash       text,
  code_expires_at timestamptz,
  code_tries      smallint not null default 0,
  opted_out_at    timestamptz,
  updated_at      timestamptz not null default now()
);
alter table public.text_settings add constraint text_settings_phone_check check (phone ~ (
  '^\+(1(?!(242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876|900|976))'
  || '[2-9][0-9]{2}[2-9][0-9]{6}'
  || '|44(1[0-9]{8,9}|[23][0-9]{9}|7[1-57-9][0-9]{8})'
  || '|234[789][01][0-9]{8})$'));
alter table public.text_settings enable row level security;
grant select (owner_id, phone, verified_at, mode, opted_out_at, updated_at) on public.text_settings to authenticated;
grant all on public.text_settings to service_role;
create policy text_settings_read_own on public.text_settings for select to authenticated
  using (owner_id = (select auth.uid()));

-- Texts waiting for the worker (verification codes). Kept two days for rate limits.
create table public.text_outbox (
  id         bigint generated always as identity primary key,
  owner_id   text not null references auth."user" (id) on delete cascade,
  phone      text not null,
  body       text not null,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  error      text
);
create index text_outbox_pending on public.text_outbox (created_at) where sent_at is null and error is null;
create index text_outbox_owner on public.text_outbox (owner_id, created_at);
create index text_outbox_phone on public.text_outbox (phone, created_at);
alter table public.text_outbox enable row level security;
grant all on public.text_outbox to service_role;

create function public.start_text_verification(phone text) returns void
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
  if public.available_credits(uid) < place.credits_per_text then
    raise exception 'add credits before turning on texts' using errcode = 'P0001', hint = 'texts_credits';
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

create function public.confirm_text_code(code text) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
  s public.text_settings;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into s from public.text_settings where owner_id = uid for update;
  if s is null or s.code_hash is null or s.code_expires_at < now() or s.code_tries >= 5 then
    return false;
  end if;
  if md5(btrim(code) || uid) <> s.code_hash then
    update public.text_settings set code_tries = code_tries + 1, updated_at = now() where owner_id = uid;
    return false;
  end if;
  update public.text_settings
  set verified_at = now(), mode = 'alerts', code_hash = null, code_expires_at = null, code_tries = 0, updated_at = now()
  where owner_id = uid;
  return true;
end;
$$;

create function public.set_text_mode(mode text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if mode not in ('off', 'alerts', 'all') then
    raise exception 'unknown mode' using errcode = '22023';
  end if;
  update public.text_settings s set mode = set_text_mode.mode, opted_out_at = null, updated_at = now()
  where s.owner_id = auth.uid() and s.verified_at is not null;
  if not found then
    raise exception 'confirm your number first' using errcode = 'P0001', hint = 'texts_unverified';
  end if;
end;
$$;

create function public.remove_text_phone() returns void
  language sql security definer set search_path = ''
as $$
  delete from public.text_settings where owner_id = auth.uid();
$$;

-- Charges one text by segments at the country's rate. Returns the credits taken, 0 when they can't afford it.
create function public.charge_text(owner text, segments integer, note text) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  rate integer;
  total integer;
begin
  select c.credits_per_text into rate
  from public.text_settings s join public.countries c on c.id = public.country_of(s.phone)
  where s.owner_id = owner;
  if rate is null then
    return 0;
  end if;
  total := rate * greatest(segments, 1);
  perform 1 from public.credit_balances where owner_id = owner for update;
  if public.available_credits(owner) < total then
    return 0;
  end if;
  insert into public.credit_ledger (owner_id, delta, kind, note) values (owner, -total, 'text', left(note, 300));
  return total;
end;
$$;

revoke all on function public.start_text_verification(text), public.confirm_text_code(text), public.set_text_mode(text),
  public.remove_text_phone(), public.charge_text(text, integer, text) from public;
grant execute on function public.start_text_verification(text), public.confirm_text_code(text), public.set_text_mode(text),
  public.remove_text_phone() to authenticated;
grant execute on function public.charge_text(text, integer, text) to service_role;
