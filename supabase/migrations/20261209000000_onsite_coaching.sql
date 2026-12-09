-- ============================================================
-- Onsite coaching: session length, where it happens and the
-- travel fee. NOT applied yet.
--
-- Run in the Supabase SQL Editor BEFORE deploying the code that
-- writes these columns (onsite bookings would fail without them).
-- All columns are empty for existing and online bookings.
--
-- Only /api/bookings (service role) writes them. Students read
-- their own through the existing "read own bookings" policy.
-- ============================================================

begin;

-- 1. Session length in hours (onsite offers 1, 1.5 and 2).
alter table public.coaching_bookings
  add column if not exists duration_hours numeric(3,1);
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_duration_hours_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_duration_hours_check
  check (duration_hours is null or (duration_hours > 0 and duration_hours <= 8));

-- 2. Where: the student's place ('home') or a public place ('public').
alter table public.coaching_bookings
  add column if not exists location_type text;
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_location_type_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_location_type_check
  check (location_type is null or location_type in ('home', 'public'));

-- 3. Public place name (mall / building), address found on the map,
--    the student's notes, and the pinned point.
alter table public.coaching_bookings
  add column if not exists place_name text,
  add column if not exists location_address text,
  add column if not exists location_notes text,
  add column if not exists location_lat double precision,
  add column if not exists location_lng double precision;

-- 4. Travel fee included in amount_thb (not refunded on late cancellation).
alter table public.coaching_bookings
  add column if not exists travel_fee_thb integer;
alter table public.coaching_bookings
  drop constraint if exists coaching_bookings_travel_fee_check;
alter table public.coaching_bookings
  add constraint coaching_bookings_travel_fee_check
  check (travel_fee_thb is null or travel_fee_thb >= 0);

commit;
