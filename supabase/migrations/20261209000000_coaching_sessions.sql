-- ============================================================
-- Coaching sessions: one row per booked live session, so students
-- can pick a free time slot and two sessions can never overlap.
-- NOT applied yet.
--
-- Run in the Supabase SQL Editor BEFORE testing the booking form
-- with the slot picker. It only adds a new table: existing tables
-- and the current production site are not affected.
-- Needs 20261208000000_booking_ongoing_meet_sessions.sql first
-- (the booking route also fills coaching_bookings.session_at).
--
-- Only the server (service role) reads and writes this table: the
-- browser gets free start times from /api/slots, never other
-- students' sessions, so there are no RLS policies on purpose.
-- ============================================================

begin;

create extension if not exists btree_gist;

create table if not exists public.coaching_sessions (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.coaching_bookings(id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      text not null default 'scheduled'
              constraint coaching_sessions_status_check
              check (status = any (array['scheduled', 'done', 'cancelled'])),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint coaching_sessions_time_check check (ends_at > starts_at),

  -- Two scheduled sessions can never overlap, even if two students
  -- submit at the same moment: the second insert fails with 23P01.
  constraint coaching_sessions_no_overlap
    exclude using gist (tstzrange(starts_at, ends_at) with &&)
    where (status = 'scheduled')
);

create index if not exists coaching_sessions_booking_id_idx
  on public.coaching_sessions (booking_id);

drop trigger if exists set_updated_at on public.coaching_sessions;
create trigger set_updated_at
  before update on public.coaching_sessions
  for each row execute function public.update_updated_at();

alter table public.coaching_sessions enable row level security;

-- Existing bookings that already have a session time take their slot,
-- so new students can't book on top of them.
insert into public.coaching_sessions (booking_id, starts_at, ends_at)
select b.id,
       b.session_at,
       b.session_at + case when b.service ilike '%30-Min%' then interval '30 minutes'
                           else interval '60 minutes' end
from public.coaching_bookings b
where b.session_at is not null
  and b.session_at > now()
  and b.status = any (array['pending', 'confirmed', 'ongoing'])
  and not exists (select 1 from public.coaching_sessions s where s.booking_id = b.id)
on conflict do nothing;

commit;
