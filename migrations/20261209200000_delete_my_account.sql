-- Self-service account deletion. The app data goes at once; the sign-in itself is removed by the
-- worker on its next tick, because only the auth admin API (service role) can delete auth users.

create table public.account_deletions (
  user_id      text primary key,
  requested_at timestamptz not null default now()
);
alter table public.account_deletions enable row level security;
grant all on public.account_deletions to service_role;

create function public.delete_my_account() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  uid text := auth.uid();
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  delete from public.alerts where owner_id = uid;
  delete from public.calls where owner_id = uid;
  delete from public.people where owner_id = uid;
  delete from public.admins where user_id = uid;
  insert into public.account_deletions (user_id) values (uid) on conflict do nothing;
end;
$$;
revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
