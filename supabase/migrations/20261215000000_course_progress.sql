-- ============================================================
-- Course progress: one row per student per course, so progress
-- follows the student across devices and the admin page can show
-- who is watching what. NOT applied yet.
--
-- Run once in the Supabase SQL Editor. It only adds a new table:
-- existing tables are not changed. Until it is run, the course page
-- keeps working as before (progress stays in the browser only) and
-- the admin Progress tab says the table is missing.
-- Safe to run more than once.
-- ============================================================

begin;

create table if not exists public.course_progress (
  user_id           uuid not null references auth.users(id) on delete cascade,
  course_slug       text not null,
  -- Lesson ids (0-based, as in the course page) the student has completed.
  completed_lessons integer[] not null default '{}',
  -- The lesson the student last opened.
  last_lesson       integer,
  last_seen_at      timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (user_id, course_slug),
  constraint course_progress_completed_size check (cardinality(completed_lessons) <= 200),
  constraint course_progress_last_lesson_range check (last_lesson is null or last_lesson between 0 and 199)
);

drop trigger if exists set_updated_at on public.course_progress;
create trigger set_updated_at
  before update on public.course_progress
  for each row execute function public.update_updated_at();

alter table public.course_progress enable row level security;

-- Students read their own rows; admins read everyone's.
drop policy if exists "Read own progress, admins read all" on public.course_progress;
create policy "Read own progress, admins read all" on public.course_progress
  for select to authenticated
  using (public.is_admin() or auth.uid() = user_id);

-- Students write only their own row, and only for a course they have.
drop policy if exists "Insert own progress" on public.course_progress;
create policy "Insert own progress" on public.course_progress
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.course_purchases p
      where p.user_id = auth.uid() and p.course_slug = course_progress.course_slug
    )
  );

drop policy if exists "Update own progress" on public.course_progress;
create policy "Update own progress" on public.course_progress
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Logged-out visitors get nothing; students can't delete or truncate.
revoke all on public.course_progress from anon;
revoke all on public.course_progress from authenticated;
grant select, insert, update on public.course_progress to authenticated;
grant select, insert, update, delete on public.course_progress to service_role;

commit;
