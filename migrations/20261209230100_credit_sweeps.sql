-- Worker sweeps: charge answered calls that slipped through, and give the trial to accounts without one.

create function public.charge_uncharged() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  total integer := 0;
begin
  for c in
    select cl.id from public.calls cl
    where cl.status in ('recorded', 'processing', 'completed') and cl.answered_at is not null
      and cl.created_at > now() - interval '3 days'
      and not exists (select 1 from public.credit_ledger l where l.call_id = cl.id and l.kind = 'call')
    limit 100
  loop
    total := total + public.charge_call(c.id);
  end loop;
  return total;
end;
$$;
revoke all on function public.charge_uncharged() from public;
grant execute on function public.charge_uncharged() to service_role;

create function public.grant_missing_trials() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  a record;
  n integer := 0;
begin
  for a in
    select ac.user_id, ac.email from public.accounts ac
    where not exists (select 1 from public.credit_ledger l where l.owner_id = ac.user_id and l.kind = 'trial')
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
revoke all on function public.grant_missing_trials() from public;
grant execute on function public.grant_missing_trials() to service_role;

-- An admin settles a payment no account matched: credit it to an account, or just mark it handled.
create function public.admin_resolve_payment(payment bigint, target text) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  p public.payments_unmatched;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select * into p from public.payments_unmatched where id = payment and resolved_at is null for update;
  if not found then
    raise exception 'that payment is already settled' using errcode = '22023';
  end if;
  if coalesce(target, '') <> '' then
    if p.credits is null or p.credits <= 0 then
      raise exception 'that payment has no credits to give' using errcode = '22023';
    end if;
    insert into public.credit_ledger (owner_id, delta, kind, external_ref, payment_intent, amount_cents, note, created_by)
    values (target, p.credits, 'purchase', p.stripe_ref, p.payment_intent, p.amount_cents,
            format('Bought %s credits (matched by hand)', p.credits), auth.uid());
  end if;
  update public.payments_unmatched set resolved_at = now(), owner_id = coalesce(nullif(target, ''), owner_id)
  where id = payment;
  return case when coalesce(target, '') <> '' then 'credited' else 'dismissed' end;
end;
$$;
revoke all on function public.admin_resolve_payment(bigint, text) from public;
grant execute on function public.admin_resolve_payment(bigint, text) to authenticated;
