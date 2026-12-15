import { supabase } from '@/lib/supabase'

/** One student's progress in one course, as stored in public.course_progress. */
export interface CourseProgressRow {
  user_id: string
  course_slug: string
  completed_lessons: number[]
  last_lesson: number | null
  last_seen_at: string
}

/**
 * Reads the student's saved progress. `undefined` = no row yet; `null` = couldn't
 * read it (offline, or the table isn't created yet), so the caller keeps local progress.
 */
export async function fetchProgress(userId: string, courseSlug: string): Promise<CourseProgressRow | undefined | null> {
  const { data, error } = await supabase
    .from('course_progress')
    .select('user_id,course_slug,completed_lessons,last_lesson,last_seen_at')
    .eq('user_id', userId)
    .eq('course_slug', courseSlug)
    .maybeSingle()
  if (error) return null
  return data ?? undefined
}

// Saves run one after another so a slow request can never overwrite a newer one.
let queue: Promise<unknown> = Promise.resolve()

/** Saves the whole progress row. Failures are ignored: the browser copy still has it. */
export function saveProgressRemote(
  userId: string,
  courseSlug: string,
  completedLessons: number[],
  lastLesson: number,
): Promise<boolean> {
  const run = async () => {
    const { error } = await supabase.from('course_progress').upsert(
      {
        user_id: userId,
        course_slug: courseSlug,
        completed_lessons: [...completedLessons].sort((a, b) => a - b),
        last_lesson: lastLesson,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,course_slug' },
    )
    return !error
  }
  const next = queue.then(run, run)
  queue = next.catch(() => false)
  return next
}
