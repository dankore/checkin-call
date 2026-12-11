-- The whole spoken conversation, turn by turn: [{ "who": "caller" | "person", "text": "...", "at": "..." }].
-- `answers` stays the per-question record, now holding what the person meant after any correction.

alter table public.calls
  add column turns jsonb not null default '[]'::jsonb
  check (jsonb_typeof(turns) = 'array' and jsonb_array_length(turns) <= 80);
