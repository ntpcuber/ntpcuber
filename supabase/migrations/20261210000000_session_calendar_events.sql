-- ============================================================
-- Google Calendar events for coaching sessions. NOT applied yet.
--
-- Run in the Supabase SQL Editor BEFORE deploying the code that
-- creates Calendar events and Meet links (admin saves would report
-- a calendar error without these columns). Existing rows start empty.
--
-- calendar_event_id   the event in the coach's Google Calendar
-- calendar_starts_at  the start time the event currently has, so the
--                     server can tell when a session was moved
-- ============================================================

begin;

alter table public.coaching_sessions
  add column if not exists calendar_event_id  text,
  add column if not exists calendar_starts_at timestamptz;

-- Same access as the rest of the table (see 20261209000100).
grant select, insert, update, delete on public.coaching_sessions to service_role;

commit;
