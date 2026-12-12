-- Plan and call-allowance rules, checked against the local stack and rolled back at the end:
-- deploy/omen-dev.sh run scripts/check-credits.sh  (expect: ALL PASSED, rolling back)
do $$
declare
  a text := (select id from auth."user" where email = 'check-a@example.test');
  adm text := (select id from auth."user" where email = 'check-admin@example.test');
  b text := (select id from auth."user" where email = 'check-b@example.test');
  c text := (select id from auth."user" where email = 'check-c@example.test'); -- not verified
  pid uuid;
  cid uuid;
  n integer;
  r text;
  ok jsonb := jsonb_build_object('name', 'Mum', 'phone', '+13195550111', 'from_name', 'Sam',
    'questions', jsonb_build_array('How are you today?'), 'alert_emails', jsonb_build_array('sam@example.test'));
  bad jsonb;
begin
  assert a is not null and adm is not null and b is not null and c is not null, 'test users exist';
  delete from public.people where owner_id in (a, adm, b, c);
  delete from public.credit_ledger where owner_id in (a, adm, b, c);
  delete from public.credit_balances where owner_id in (a, adm, b, c);
  delete from public.account_billing where owner_id in (a, adm, b, c);
  delete from public.trial_claims where owner_id in (a, adm, b, c);
  delete from public.accounts where user_id in (b, c);
  insert into public.admins (user_id) values (adm) on conflict do nothing;
  insert into public.accounts (user_id, email, email_verified, synced_at)
  values (b, 'b@example.test', true, now()), (c, 'c@example.test', false, now());
  insert into public.people (owner_id, name, phone, from_name, questions, alert_emails)
  values (a, 'Mum', '+13195550111', 'Sam', '["How are you?"]', '{sam@example.test}');

  -- Trial once per account: 4 calls for 30 days.
  assert public.grant_trial(a, 'ck-ui-local@dankore.com') = 4, 'first trial';
  assert public.grant_trial(a, 'ck-ui-local@dankore.com') = 0, 'second trial';
  assert (select balance from public.credit_balances where owner_id = a) = 4, 'balance after trial';
  assert public.can_place_call(a), 'trial can call';

  -- Same Gmail person under another account gets nothing.
  assert public.grant_trial(adm, 'dankoresoftware+localadmin@gmail.com') = 4, 'admin trial';
  assert public.grant_trial(b, 'dank.oresoftware+other@googlemail.com') = 0, 'alias trial refused';
  assert exists (select 1 from public.credit_ledger where owner_id = b and kind = 'trial' and delta = 0), 'zero trial row';

  -- Answered call costs one slot, charged once.
  select id into pid from public.people where owner_id = a limit 1;
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'completed', 'manual', now() - interval '150 seconds', now()) returning id into cid;
  assert public.charge_call(cid) = 1, 'charge';
  assert public.charge_call(cid) = 0, 'charge twice';
  assert (select balance from public.credit_balances where owner_id = a) = 3, 'balance after call';

  -- Long call still costs one.
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'recorded', 'manual', now() - interval '20 minutes', now()) returning id into cid;
  assert public.charge_call(cid) = 1, 'long still one';
  assert (select balance from public.credit_balances where owner_id = a) = 2, 'balance after long';

  -- Missed call is free.
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'no_answer', 'manual', null, now()) returning id into cid;
  assert public.charge_call(cid) = 0, 'missed free';

  -- A ringing call holds one slot.
  insert into public.calls (owner_id, person_id, status, reason) values (a, pid, 'dialing', 'manual') returning id into cid;
  assert public.available_credits(a) = 1, 'held';
  delete from public.calls where id = cid;
  assert public.available_credits(a) = 2, 'released';

  -- Activate a paid plan: resets allowance to plan size.
  r := public.activate_plan(a, 'weekly', 5, 199, now(), now() + interval '30 days',
    'cus_test', 'sub_test', 'price_weekly', 'cs:test_1', 'pi_test_1');
  assert r = 'activated', 'activate ' || r;
  assert public.activate_plan(a, 'weekly', 5, 199, now(), now() + interval '30 days',
    'cus_test', 'sub_test', 'price_weekly', 'cs:test_1', 'pi_test_1') = 'duplicate', 'dup';
  assert (select balance from public.credit_balances where owner_id = a) = 5, 'after plan';
  assert (select status from public.account_billing where owner_id = a) = 'active', 'active';

  assert public.activate_plan(null, 'weekly', 5, 199, now(), now() + interval '30 days',
    null, null, null, 'cs:test_2', null) = 'unmatched', 'unmatched';

  -- Cancel zeros the allowance.
  assert public.cancel_plan(a, 'sub_test', 'sub-del:sub_test') = 'canceled', 'cancel';
  assert (select balance from public.credit_balances where owner_id = a) = 0, 'after cancel';
  assert not public.can_place_call(a), 'canceled cannot call';

  -- Balances always equal the ledger.
  assert not exists (
    select 1 from public.credit_balances b2
    where b2.balance <> (select coalesce(sum(delta), 0) from public.credit_ledger l where l.owner_id = b2.owner_id)
  ), 'cache matches ledger';

  -- Non-admin can't adjust.
  perform set_config('request.jwt.claims', json_build_object('sub', a)::text, true);
  begin
    perform public.admin_adjust_credits(a, 100, 'nope');
    raise exception 'non-admin adjusted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  assert public.admin_adjust_credits(a, 100, 'Demo calls') = 100, 'admin adjust';

  -- Trials need a verified email, from the token or the synced account.
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'email', 'c@example.test', 'email_verified', false)::text, true);
  assert public.claim_trial() = 0, 'unverified token gets no trial';
  assert public.grant_missing_trials() >= 0 and not exists (
    select 1 from public.credit_ledger where owner_id = c), 'sweep skips unverified';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'email', 'c@example.test', 'email_verified', true)::text, true);
  assert public.claim_trial() = 4, 'verified token gets the trial';

  -- People inputs the worker and emails rely on.
  foreach bad in array array[
    '{"timezone": "Not/AZone"}', '{"timezone": "posix/America/Chicago"}',
    '{"questions": [{"x": 1}]}', '{"questions": ["See evil.example now"]}', '{"questions": []}',
    '{"name": "Win at evil.example"}', '{"from_name": "Mom\nClick"}', '{"name": "a@b.c"}',
    '{"alert_emails": ["not an email"]}', '{"alert_emails": ["x@example.test", "X@example.test"]}',
    '{"phone": "+18765550111"}', '{"phone": "+19005550111"}', '{"phone": "+13191550111"}',
    '{"phone": "+449098790000"}', '{"phone": "+447011111111"}'
  ]::jsonb[] loop
    begin
      insert into public.people (owner_id, name, phone, from_name, questions, alert_emails, timezone)
      select a, x.name, x.phone, x.from_name, x.questions, x.alert_emails, coalesce(x.timezone, 'America/Chicago')
      from jsonb_populate_record(null::public.people, ok || bad) x;
      raise exception 'accepted %', bad;
    exception when check_violation then null;
    end;
  end loop;
  foreach bad in array array[
    '{}', '{"phone": "+447700900123"}', '{"phone": "+441632960001"}', '{"phone": "+2348031234567"}',
    '{"name": "Dr. Ada O''Neil"}', '{"questions": ["Did you take your 5.30 pill?"]}', '{"timezone": "Europe/London"}'
  ]::jsonb[] loop
    insert into public.people (owner_id, name, phone, from_name, questions, alert_emails, timezone)
    select a, x.name, x.phone, x.from_name, x.questions, x.alert_emails, coalesce(x.timezone, 'America/Chicago')
    from jsonb_populate_record(null::public.people, ok || bad) x;
  end loop;

  -- Plan links are only ever Stripe payment links.
  begin
    update public.billing_settings set plans = '[{"id": "x", "name": "X", "calls": 5, "price_cents": 199, "url": "javascript:alert(1)"}]';
    raise exception 'accepted a javascript: plan link';
  exception when check_violation then null;
  end;

  raise exception 'ALL PASSED, rolling back';
end $$;
