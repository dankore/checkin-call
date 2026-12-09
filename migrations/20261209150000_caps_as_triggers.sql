-- Caps checked by policies on their own table recurse (42P17); enforce them in triggers instead.

drop policy "people_insert_own" on public.people;
create policy "people_insert_own" on public.people for insert
  to authenticated with check ((select auth.uid()) = owner_id);

drop policy "calls_insert_call_now" on public.calls;
create policy "calls_insert_call_now" on public.calls for insert
  to authenticated with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and reason = 'manual'
  );

create function public.people_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and (select count(*) from public.people p where p.owner_id = new.owner_id) >= 5 then
    raise exception 'limit reached: 5 people per account' using errcode = 'P0001', hint = 'people_cap';
  end if;
  return new;
end $$;

create trigger people_before_insert before insert on public.people
  for each row execute function public.people_before_insert();

create function public.calls_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if not exists (select 1 from public.people p where p.id = new.person_id and p.owner_id = new.owner_id) then
      raise exception 'not your person' using errcode = '42501';
    end if;
    if (select count(*) from public.calls c
         where c.owner_id = new.owner_id and c.reason = 'manual'
           and c.created_at > now() - interval '1 day') >= 5 then
      raise exception 'limit reached: 5 test calls a day' using errcode = 'P0001', hint = 'calls_cap';
    end if;
  end if;
  return new;
end $$;

create trigger calls_before_insert before insert on public.calls
  for each row execute function public.calls_before_insert();
