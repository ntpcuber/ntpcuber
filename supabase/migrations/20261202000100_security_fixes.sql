-- ============================================================
-- Security fixes on top of the baseline. NOT applied yet.
-- Run once in the Supabase SQL Editor after review.
--
-- Safe with the current code: admin writes go through the
-- /api/admin/* routes (service role, bypasses RLS); the browser
-- only does admin READS, own-row reads, and the booking insert
-- (user_id = own id or null, status never sent).
-- ============================================================

begin;

-- 1. Users could insert a purchase row for any course = free courses.
drop policy if exists "Users can insert own purchases" on public.course_purchases;

-- 2. Bookings: no self-confirmed bookings, no bookings under someone else's account.
--    (The price is still client-supplied until the server-side booking route.)
drop policy if exists "Anyone can book" on public.coaching_bookings;
create policy "Anyone can book" on public.coaching_bookings
  for insert
  with check (
    status = 'pending'
    and (user_id is null or user_id = auth.uid())
  );

-- 3. Admin writes now happen server-side, so the browser no longer needs these.
drop policy if exists "Admins can update bookings" on public.coaching_bookings;
drop policy if exists "Admins insert purchases"    on public.course_purchases;

-- 4. service_role bypasses RLS, so these policies never did anything.
drop policy if exists "Admin can update"  on public.coaching_bookings;
drop policy if exists "Admin insert only" on public.course_purchases;

-- 5. Duplicates: "Admins read all …" already covers "own rows".
drop policy if exists "Users read own bookings"      on public.coaching_bookings;
drop policy if exists "Users read own purchases"     on public.course_purchases;
drop policy if exists "Users can view own purchases" on public.course_purchases;

-- 6. profiles is unused; stop users creating/editing rows with has_paid_* = true.
drop policy if exists "Allow insert on signup"       on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

-- 7. Pin search_path (Supabase security advisor warning).
alter function public.is_admin()          set search_path = '';
alter function public.update_updated_at() set search_path = '';

-- 8. Index for dashboard / returning-client lookups.
create index if not exists coaching_bookings_user_id_idx
  on public.coaching_bookings (user_id);

-- 9. TRUNCATE ignores RLS. The public API can't send it today, but browser
--    roles have no reason to hold it (or REFERENCES/TRIGGER).
revoke truncate, references, trigger
  on public.coaching_bookings, public.course_purchases, public.profiles
  from anon, authenticated;

commit;
