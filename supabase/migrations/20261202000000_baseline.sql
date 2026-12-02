-- ============================================================
-- Baseline: the production schema as of 2026-12-02.
--
-- ALREADY APPLIED to production. Do NOT run it there.
-- It exists so the schema lives in git and a fresh database
-- (local dev, preview) can be rebuilt from scratch.
-- ============================================================


-- ─── Functions ──────────────────────────────────────────────

create or replace function public.is_admin()
returns boolean
language sql
security definer
as $function$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean,
    false
  );
$function$;

create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $function$
begin new.updated_at = now(); return new; end;
$function$;

-- Every new account gets the free beginner course.
create or replace function public.grant_default_courses()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.course_purchases (user_id, course_slug, purchased_at)
  values (new.id, '3x3-beginner', now())
  on conflict do nothing;
  return new;
end;
$function$;


-- ─── Tables ─────────────────────────────────────────────────

create table if not exists public.coaching_bookings (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references auth.users(id) on delete set null,
  name           text not null,
  email          text not null,
  service        text not null,
  wca_event      text,
  video_link     text,
  available_days text[],
  preferred_time text,
  secondary_time text,
  goal           text,
  amount_thb     integer,
  status         text not null default 'pending'
                 constraint coaching_bookings_status_check
                 check (status = any (array['pending', 'confirmed', 'completed', 'cancelled'])),
  booked_at      timestamptz default now(),
  updated_at     timestamptz default now()
);

create table if not exists public.course_purchases (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  course_slug  text not null,
  purchased_at timestamptz default now(),
  amount_thb   integer,
  constraint course_purchases_user_id_course_slug_key unique (user_id, course_slug)
);

-- Not used by the app.
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  email             text,
  has_paid_course_1 boolean default false,
  has_paid_coaching boolean default false
);


-- ─── Triggers ───────────────────────────────────────────────

drop trigger if exists set_updated_at on public.coaching_bookings;
create trigger set_updated_at
  before update on public.coaching_bookings
  for each row execute function public.update_updated_at();

drop trigger if exists on_user_created on auth.users;
create trigger on_user_created
  after insert on auth.users
  for each row execute function public.grant_default_courses();


-- ─── Row level security ─────────────────────────────────────

alter table public.coaching_bookings enable row level security;
alter table public.course_purchases  enable row level security;
alter table public.profiles          enable row level security;

-- coaching_bookings
drop policy if exists "Anyone can book" on public.coaching_bookings;
create policy "Anyone can book" on public.coaching_bookings
  for insert with check (true);

drop policy if exists "Users read own bookings" on public.coaching_bookings;
create policy "Users read own bookings" on public.coaching_bookings
  for select using (auth.uid() = user_id);

drop policy if exists "Admins read all bookings" on public.coaching_bookings;
create policy "Admins read all bookings" on public.coaching_bookings
  for select using (public.is_admin() or auth.uid() = user_id);

drop policy if exists "Admins can update bookings" on public.coaching_bookings;
create policy "Admins can update bookings" on public.coaching_bookings
  for update using (public.is_admin());

drop policy if exists "Admin can update" on public.coaching_bookings;
create policy "Admin can update" on public.coaching_bookings
  for update to service_role using (true);

-- course_purchases
drop policy if exists "Users read own purchases" on public.course_purchases;
create policy "Users read own purchases" on public.course_purchases
  for select using (auth.uid() = user_id);

drop policy if exists "Users can view own purchases" on public.course_purchases;
create policy "Users can view own purchases" on public.course_purchases
  for select using (auth.uid() = user_id);

drop policy if exists "Admins read all purchases" on public.course_purchases;
create policy "Admins read all purchases" on public.course_purchases
  for select using (public.is_admin() or auth.uid() = user_id);

drop policy if exists "Users can insert own purchases" on public.course_purchases;
create policy "Users can insert own purchases" on public.course_purchases
  for insert with check (auth.uid() = user_id);

drop policy if exists "Admins insert purchases" on public.course_purchases;
create policy "Admins insert purchases" on public.course_purchases
  for insert to authenticated with check (public.is_admin());

drop policy if exists "Admin insert only" on public.course_purchases;
create policy "Admin insert only" on public.course_purchases
  for insert to service_role with check (true);

-- profiles
drop policy if exists "Allow insert on signup" on public.profiles;
create policy "Allow insert on signup" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);


-- ─── Grants ─────────────────────────────────────────────────
-- anon/authenticated have Supabase's default full table privileges; RLS is
-- what actually restricts them.
grant all on public.coaching_bookings, public.course_purchases, public.profiles
  to anon, authenticated;

-- service_role originally had only REFERENCES, TRIGGER, TRUNCATE.
grant references, trigger, truncate
  on public.coaching_bookings, public.course_purchases, public.profiles
  to service_role;

-- Added 2026-12-02 so the /api/admin/* routes (service-role key) can write.
grant usage on schema public to service_role;
grant select, insert, update, delete
  on public.coaching_bookings, public.course_purchases
  to service_role;
