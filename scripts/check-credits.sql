-- Credit rules, checked against the local stack and rolled back at the end:
-- aws amplifygen3 local db query "$(cat scripts/check-credits.sql)"  (expect: ALL PASSED, rolling back)
-- It uses the local test accounts ck-ui-local, local admin and otp-test; edit the ids for another stack.
do $$
declare
  a text := '8QG4O70s3mMEDs6nCrVSNjSehQ9FrG7z';   -- ck-ui-local, owns a person
  adm text := 'HJGEl8HAoV9QjHy3gA6qitui8XtDyd4o'; -- local admin
  b text := (select user_id from public.accounts where email = 'otp-test@dankore.com');
  pid uuid;
  cid uuid;
  cid2 uuid;
  n integer;
  r text;
begin
  assert b is not null, 'otp-test account is synced';
  delete from public.credit_ledger where owner_id in (a, adm, b);
  delete from public.credit_balances where owner_id in (a, adm, b);
  delete from public.trial_claims where owner_id in (a, adm, b);

  -- Trial once per account.
  assert public.grant_trial(a, 'ck-ui-local@dankore.com') = 10, 'first trial';
  assert public.grant_trial(a, 'ck-ui-local@dankore.com') = 0, 'second trial';
  assert (select balance from public.credit_balances where owner_id = a) = 10, 'balance after trial';

  -- Same Gmail person under another account gets nothing.
  assert public.grant_trial(adm, 'dankoresoftware+localadmin@gmail.com') = 10, 'admin trial';
  assert public.grant_trial(b, 'dank.oresoftware+other@googlemail.com') = 0, 'alias trial refused';
  assert exists (select 1 from public.credit_ledger where owner_id = b and kind = 'trial' and delta = 0), 'zero trial row';

  -- Answered call: 2.5 minutes rounds up to 3, charged once.
  select id into pid from public.people where owner_id = a limit 1;
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'completed', 'manual', now() - interval '150 seconds', now()) returning id into cid;
  assert public.charge_call(cid) = 3, 'charge';
  assert public.charge_call(cid) = 0, 'charge twice';
  assert (select balance from public.credit_balances where owner_id = a) = 7, 'balance after call';

  -- Long call is capped at 5 minutes.
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'recorded', 'manual', now() - interval '20 minutes', now()) returning id into cid2;
  assert public.charge_call(cid2) = 5, 'cap';
  assert (select balance from public.credit_balances where owner_id = a) = 2, 'balance after cap';

  -- Missed call is free.
  insert into public.calls (owner_id, person_id, status, reason, answered_at, ended_at)
  values (a, pid, 'no_answer', 'manual', null, now()) returning id into cid;
  assert public.charge_call(cid) = 0, 'missed free';

  -- A ringing call holds one max call.
  insert into public.calls (owner_id, person_id, status, reason) values (a, pid, 'dialing', 'manual') returning id into cid;
  assert public.available_credits(a) = 2 - 5, 'held';
  delete from public.calls where id = cid;
  assert public.available_credits(a) = 2, 'released';

  -- Payment, duplicate, partial refunds, dispute after full refund.
  r := public.record_payment('cs_test_1', a, 'ck-ui-local@dankore.com', 25, 500, 'pi_test_1');
  assert r = 'credited', 'payment ' || r;
  assert public.record_payment('cs_test_1', a, 'ck-ui-local@dankore.com', 25, 500, 'pi_test_1') = 'duplicate', 'dup';
  assert public.record_payment('cs_test_2', null, 'nobody@example.com', 25, 500, 'pi_test_2') = 'unmatched', 'unmatched';
  assert (select balance from public.credit_balances where owner_id = a) = 27, 'after payment';
  n := public.record_reversal('refund', 'ch_1:250', 'pi_test_1', 250);
  assert n = 13, 'half refund ' || n;
  n := public.record_reversal('refund', 'ch_1:250', 'pi_test_1', 250);
  assert n = 0, 'same refund event twice ' || n;
  n := public.record_reversal('refund', 'ch_1:500', 'pi_test_1', 500);
  assert n = 12, 'rest refunded ' || n;
  n := public.record_reversal('dispute', 'dp_1', 'pi_test_1', 500);
  assert n = 0, 'dispute after refund ' || n;
  assert (select balance from public.credit_balances where owner_id = a) = 2, 'after reversals';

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
  assert public.admin_adjust_credits(a, 100, 'Demo credits') = 102, 'admin adjust';

  raise exception 'ALL PASSED, rolling back';
end $$;
