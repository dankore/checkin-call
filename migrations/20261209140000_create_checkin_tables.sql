-- People to call, their schedule and consent; calls (one row per attempt); alerts for the owner.

create table public.people (
  id             uuid primary key default gen_random_uuid(),
  owner_id       text not null default auth.uid() references auth."user"(id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 60),
  phone          text not null check (phone ~ '^\+1[2-9][0-9]{9}$'),
  from_name      text not null check (char_length(from_name) between 1 and 60),
  template       text not null default 'custom'
                 check (template in ('student', 'elder', 'recovery', 'worker', 'custom')),
  questions      jsonb not null
                 check (jsonb_typeof(questions) = 'array'
                        and jsonb_array_length(questions) between 1 and 5),
  notes          text not null default '' check (char_length(notes) <= 500),
  days           smallint[] not null default '{1,3,5}'
                 check (cardinality(days) between 1 and 7 and days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  call_time      time not null default '19:00',
  timezone       text not null default 'America/Chicago' check (char_length(timezone) <= 64),
  voice          text not null default 'Joanna' check (voice in ('Joanna', 'Matthew', 'Ruth', 'Stephen')),
  alert_emails   text[] not null check (cardinality(alert_emails) between 1 and 3),
  max_retries    smallint not null default 2 check (max_retries between 0 and 3),
  retry_minutes  smallint not null default 10 check (retry_minutes between 5 and 60),
  active         boolean not null default true,
  consent_status text not null default 'pending' check (consent_status in ('pending', 'granted', 'declined')),
  consent_at     timestamptz,
  next_call_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index people_owner_idx on public.people (owner_id);
create index people_due_idx on public.people (next_call_at) where active;

-- A new phone number needs fresh consent; a schedule change makes the worker plan the next call again.
create function public.people_before_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.phone is distinct from old.phone then
    new.consent_status := 'pending';
    new.consent_at := null;
  end if;
  if new.days is distinct from old.days
     or new.call_time is distinct from old.call_time
     or new.timezone is distinct from old.timezone
     or (new.active and not old.active) then
    new.next_call_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger people_before_update before update on public.people
  for each row execute function public.people_before_update();

alter table public.people enable row level security;

create policy "people_select_own" on public.people for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "people_insert_own" on public.people for insert
  to authenticated with check (
    (select auth.uid()) = owner_id
    and (select count(*) from public.people p where p.owner_id = (select auth.uid())) < 5
  );
create policy "people_update_own" on public.people for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "people_delete_own" on public.people for delete
  to authenticated using ((select auth.uid()) = owner_id);

-- Owners never write consent or the worker's planning columns.
grant select, delete on public.people to authenticated;
grant insert (name, phone, from_name, template, questions, notes, days, call_time, timezone, voice,
              alert_emails, max_retries, retry_minutes, active)
  on public.people to authenticated;
grant update (name, phone, from_name, template, questions, notes, days, call_time, timezone, voice,
              alert_emails, max_retries, retry_minutes, active)
  on public.people to authenticated;
grant select, insert, update, delete on public.people to service_role;


create table public.calls (
  id             uuid primary key default gen_random_uuid(),
  owner_id       text not null default auth.uid() references auth."user"(id) on delete cascade,
  person_id      uuid not null references public.people(id) on delete cascade,
  status         text not null default 'queued'
                 check (status in ('queued', 'dialing', 'in_progress', 'recorded', 'processing',
                                   'completed', 'no_answer', 'declined', 'failed', 'skipped')),
  reason         text not null default 'manual' check (reason in ('scheduled', 'manual', 'retry')),
  attempt        smallint not null default 1,
  scheduled_for  timestamptz not null default now(),
  transaction_id text,
  started_at     timestamptz,
  answered_at    timestamptz,
  ended_at       timestamptz,
  answers        jsonb not null default '[]'::jsonb,
  summary        text,
  mood           smallint check (mood between 1 and 5),
  energy         smallint check (energy between 1 and 5),
  concern        text check (concern in ('none', 'watch', 'urgent')),
  flags          jsonb not null default '[]'::jsonb,
  change_note    text,
  error          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index calls_owner_idx on public.calls (owner_id);
create index calls_person_idx on public.calls (person_id, created_at desc);
create index calls_queue_idx on public.calls (status, scheduled_for);
create index calls_transaction_idx on public.calls (transaction_id);

alter table public.calls enable row level security;

create policy "calls_select_own" on public.calls for select
  to authenticated using ((select auth.uid()) = owner_id);
-- "Call now": only a queued manual call, for one of the owner's own people, at most 5 a day.
create policy "calls_insert_call_now" on public.calls for insert
  to authenticated with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and reason = 'manual'
    and exists (select 1 from public.people p where p.id = person_id and p.owner_id = (select auth.uid()))
    and (select count(*) from public.calls c
          where c.owner_id = (select auth.uid()) and c.reason = 'manual'
            and c.created_at > now() - interval '1 day') < 5
  );

grant select on public.calls to authenticated;
grant insert (person_id, status, reason) on public.calls to authenticated;
grant select, insert, update, delete on public.calls to service_role;


create table public.alerts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null references auth."user"(id) on delete cascade,
  person_id  uuid not null references public.people(id) on delete cascade,
  call_id    uuid references public.calls(id) on delete set null,
  level      text not null check (level in ('info', 'watch', 'urgent')),
  title      text not null,
  body       text not null default '',
  emailed_at timestamptz,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index alerts_owner_idx on public.alerts (owner_id, created_at desc);
create index alerts_person_idx on public.alerts (person_id);

alter table public.alerts enable row level security;

create policy "alerts_select_own" on public.alerts for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "alerts_update_own" on public.alerts for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

grant select on public.alerts to authenticated;
grant update (read_at) on public.alerts to authenticated;
grant select, insert, update, delete on public.alerts to service_role;
