-- ============================================================
-- Coaching bookings: 'ongoing' status, Google Meet link, session
-- time and a sessions-used counter. NOT applied yet.
--
-- Run in the Supabase SQL Editor BEFORE deploying the code that
-- uses these columns (admin saves would fail without them).
-- Existing rows keep their status; the new columns start empty / 0.
--
-- Only the admin API (service role) writes these columns. Students
-- read them through the existing "read own bookings" policy.
-- ============================================================

begin;

-- 1. New status: started but not finished (e.g. a Mastery Pack mid-way).
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_status_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_status_check
  check (status = any (array['pending', 'confirmed', 'ongoing', 'completed', 'cancelled']));

-- 2. Google Meet link the coach pastes in from the admin page.
alter table public.coaching_bookings
  add column if not exists meet_link text;
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_meet_link_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_meet_link_check
  check (meet_link is null or meet_link ~ '^https://meet\.google\.com/[A-Za-z0-9/?=&._-]+$');

-- 3. Agreed date/time of the (next) session.
alter table public.coaching_bookings
  add column if not exists session_at timestamptz;

-- 4. How many sessions of the booking have been delivered (e.g. 2 of 4).
alter table public.coaching_bookings
  add column if not exists sessions_used integer not null default 0;
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_sessions_used_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_sessions_used_check
  check (sessions_used between 0 and 50);

commit;
