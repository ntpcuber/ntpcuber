"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle, Circle } from "lucide-react";
import { getUser } from "@/lib/supabase";
import { useLang } from "@/context/LanguageContext";
import CoursePlayer, { type PlayerPrefs } from "@/components/CoursePlayer";
import { BEGINNER_COURSE_SLUG as COURSE_SLUG, COURSE_LESSONS } from "@/lib/beginnerCourse";
import { fetchProgress, saveProgressRemote } from "@/lib/courseProgress";

const LEGACY_PROGRESS_KEY = "3x3-beginner-progress";
const COMPLETE_THRESHOLD = 0.9;

const content = {
  en: {
    loading: "Loading course…",
    back: "← Back",
    done: "Done",
    previous: "Previous",
    next: "Next Lesson",
    courseContent: "Course Content",
    markComplete: "Mark as complete",
    markIncomplete: "Mark as incomplete",
    completed: "Completed",
    player: {
      play: "Play",
      pause: "Pause",
      mute: "Mute",
      unmute: "Unmute",
      volume: "Volume",
      seek: "Seek",
      speed: "Playback speed",
      fullscreen: "Fullscreen",
      exitFullscreen: "Exit fullscreen",
    },
  },
  th: {
    loading: "กำลังโหลดคอร์ส…",
    back: "← กลับ",
    done: "เสร็จแล้ว",
    previous: "บทก่อนหน้า",
    next: "บทถัดไป",
    courseContent: "เนื้อหาคอร์ส",
    markComplete: "ทำเครื่องหมายว่าเรียนจบ",
    markIncomplete: "ยกเลิกเครื่องหมายเรียนจบ",
    completed: "เรียนจบแล้ว",
    player: {
      play: "เล่น",
      pause: "หยุดชั่วคราว",
      mute: "ปิดเสียง",
      unmute: "เปิดเสียง",
      volume: "ระดับเสียง",
      seek: "เลื่อนตำแหน่งวิดีโอ",
      speed: "ความเร็วในการเล่น",
      fullscreen: "เต็มจอ",
      exitFullscreen: "ออกจากโหมดเต็มจอ",
    },
  },
};

const progressKey = (userId: string) => `${COURSE_SLUG}-progress:${userId}`;
// Set once this browser's old, local-only progress has been copied to the database.
const syncedKey = (userId: string) => `${COURSE_SLUG}-synced:${userId}`;

const isLessonId = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < COURSE_LESSONS.length;

/** Reads saved progress; bad or missing data means "no progress", never a crash. */
function loadProgress(userId: string): number[] {
  try {
    const raw = localStorage.getItem(progressKey(userId)) ?? localStorage.getItem(LEGACY_PROGRESS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter(isLessonId))];
  } catch {
    return [];
  }
}

function saveProgress(userId: string, lessons: number[]) {
  try {
    localStorage.setItem(progressKey(userId), JSON.stringify(lessons));
    localStorage.removeItem(LEGACY_PROGRESS_KEY);
  } catch {
    // Storage full or blocked (private mode) — progress just won't persist.
  }
}

function isSynced(userId: string): boolean {
  try { return localStorage.getItem(syncedKey(userId)) === "1"; } catch { return false; }
}

function markSynced(userId: string) {
  try { localStorage.setItem(syncedKey(userId), "1"); } catch { /* ignore */ }
}

/**
 * Works out where the student is: the database copy wins, except the first time a
 * browser syncs, when its local-only progress is merged in so nothing is lost.
 * Also records the visit (last active) in the database.
 */
async function loadAndSyncProgress(userId: string): Promise<{ completed: number[]; lastLesson: number }> {
  const local = loadProgress(userId);
  const remote = await fetchProgress(userId, COURSE_SLUG);
  if (remote === null) return { completed: local, lastLesson: 0 }; // offline / table missing

  const remoteDone = (remote?.completed_lessons ?? []).filter(isLessonId);
  const completed = isSynced(userId) ? remoteDone : [...new Set([...remoteDone, ...local])];
  const lastLesson = isLessonId(remote?.last_lesson) ? remote.last_lesson : 0;

  saveProgress(userId, completed);
  if (await saveProgressRemote(userId, COURSE_SLUG, completed, lastLesson)) markSynced(userId);
  return { completed, lastLesson };
}

export default function BeginnerCoursePage() {
  const router = useRouter();
  const { lang } = useLang();
  const c = content[lang];

  const [userId, setUserId] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [completedLessons, setCompletedLessons] = useState<number[]>([]);
  const [prefs, setPrefs] = useState<PlayerPrefs>({ volume: 0.8, muted: false, rate: 1 });

  // Lessons the user un-ticked by hand; auto-complete leaves them alone until the lesson changes.
  const manuallyUnmarkedRef = useRef<Set<number>>(new Set());
  // Latest completed list, for handlers that fire between renders.
  const completedRef = useRef<number[]>([]);

  // ── Auth guard + load progress ──────────────────────────────────────────────
  useEffect(() => {
    getUser().then((user) => {
      if (!user) {
        router.replace(`/login?next=/courses/${COURSE_SLUG}`);
        return;
      }
      loadAndSyncProgress(user.id).then(({ completed, lastLesson }) => {
        completedRef.current = completed;
        setCompletedLessons(completed);
        setCurrentIndex(lastLesson); // pick up where they left off
        setUserId(user.id);
      });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!userId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-neutral-500">{c.loading}</p>
      </div>
    );
  }

  const progressPercentage = Math.round((completedLessons.length / COURSE_LESSONS.length) * 100);
  const isCurrentComplete = completedLessons.includes(currentIndex);
  const lesson = COURSE_LESSONS[currentIndex];

  // ── Handlers ────────────────────────────────────────────────────────────────
  const setLessonComplete = (idx: number, complete: boolean) => {
    const prev = completedRef.current;
    if (prev.includes(idx) === complete) return; // idempotent — no duplicates, no extra saves
    const next = complete ? [...prev, idx] : prev.filter((i) => i !== idx);
    completedRef.current = next;
    setCompletedLessons(next);
    saveProgress(userId, next);
    void saveProgressRemote(userId, COURSE_SLUG, next, currentIndex);
  };

  const goToLesson = (idx: number) => {
    if (idx < 0 || idx >= COURSE_LESSONS.length || idx === currentIndex) return;
    manuallyUnmarkedRef.current.clear();
    setAutoPlay(true);
    setCurrentIndex(idx);
    void saveProgressRemote(userId, COURSE_SLUG, completedRef.current, idx);
  };

  const handleProgress = (fraction: number) => {
    if (fraction >= COMPLETE_THRESHOLD && !manuallyUnmarkedRef.current.has(currentIndex)) {
      setLessonComplete(currentIndex, true);
    }
  };

  const toggleCurrentComplete = () => {
    if (isCurrentComplete) manuallyUnmarkedRef.current.add(currentIndex);
    else manuallyUnmarkedRef.current.delete(currentIndex);
    setLessonComplete(currentIndex, !isCurrentComplete);
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 flex flex-col">

      <header className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/courses" className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline">{c.back}</Link>
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold">{progressPercentage}% {c.done}</span>
            <div
              className="w-24 h-2 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercentage}
            >
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${progressPercentage}%` }} />
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6 flex flex-col lg:flex-row gap-6">

        <div className="flex-1 flex flex-col gap-4">
          <CoursePlayer
            key={currentIndex}
            src={lesson.url}
            autoPlay={autoPlay}
            prefs={prefs}
            onPrefsChange={setPrefs}
            onProgress={handleProgress}
            onEnded={() => goToLesson(currentIndex + 1)}
            labels={c.player}
          />

          <div className="bg-white dark:bg-neutral-900 p-6 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <h1 className="text-2xl font-bold">{lesson.title[lang]}</h1>
              <button
                type="button"
                onClick={toggleCurrentComplete}
                aria-pressed={isCurrentComplete}
                className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                  isCurrentComplete
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400"
                    : "border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                }`}
              >
                {isCurrentComplete ? <CheckCircle size={16} /> : <Circle size={16} />}
                {isCurrentComplete ? c.markIncomplete : c.markComplete}
              </button>
            </div>
            <div className="flex justify-between mt-6">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => goToLesson(currentIndex - 1)}
                className="px-6 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 disabled:opacity-50"
              >
                {c.previous}
              </button>
              <button
                type="button"
                disabled={currentIndex === COURSE_LESSONS.length - 1}
                onClick={() => goToLesson(currentIndex + 1)}
                className="px-6 py-2 rounded-lg bg-blue-600 text-white disabled:opacity-50"
              >
                {c.next}
              </button>
            </div>
          </div>
        </div>

        <aside className="lg:w-80 w-full space-y-2">
          <h2 className="font-bold text-lg px-2 mb-4">{c.courseContent}</h2>
          {COURSE_LESSONS.map((l, idx) => {
            const done = completedLessons.includes(idx);
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => goToLesson(idx)}
                aria-current={currentIndex === idx ? "true" : undefined}
                className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all ${currentIndex === idx ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`}
              >
                {done
                  ? <CheckCircle className="text-green-500 shrink-0" size={18} aria-label={c.completed} />
                  : <Circle size={18} className="shrink-0" aria-hidden="true" />
                }
                <span className="flex-1 text-sm font-medium text-left line-clamp-1">{l.title[lang]}</span>
                <span className="text-xs tabular-nums text-neutral-500 shrink-0">{l.duration}</span>
              </button>
            );
          })}
        </aside>

      </main>
    </div>
  );
}
