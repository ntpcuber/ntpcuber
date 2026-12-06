-- ============================================================
-- Bookings are created only by the server. NOT applied yet.
--
-- Run in the Supabase SQL Editor AFTER:
--   1. 20261202000100_security_fixes.sql has been applied, and
--   2. the deploy with /api/bookings is live on production
--      (the coaching page no longer inserts from the browser).
--
-- /api/bookings uses the service-role key, which bypasses RLS,
-- so the browser no longer needs any insert permission. Without
-- this policy nobody can save a booking with a made-up price
-- straight through the public API.
-- ============================================================

begin;

drop policy if exists "Anyone can book" on public.coaching_bookings;

commit;
