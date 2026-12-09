-- Covers the alerts -> calls foreign key flagged by db lint.
create index if not exists alerts_call_id_idx on public.alerts (call_id);
