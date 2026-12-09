-- ============================================================
-- Let the server (service-role key) use coaching_sessions.
--
-- In this project service_role does not get table privileges by
-- default (see the grants in 20261202000000_baseline.sql), so after
-- 20261209000000_coaching_sessions.sql the /api/slots and
-- /api/bookings routes were refused with "permission denied".
-- Safe to run more than once.
-- ============================================================

grant select, insert, update, delete on public.coaching_sessions to service_role;
