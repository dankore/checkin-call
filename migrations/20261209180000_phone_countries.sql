-- Numbers in the US/Canada, the UK and Nigeria. Whether a country can actually be called is decided by the worker.
alter table public.people drop constraint if exists people_phone_check;
alter table public.people add constraint people_phone_check
  check (phone ~ '^\+(1[2-9][0-9]{9}|44[1-9][0-9]{8,9}|234[789][01][0-9]{8})$');
