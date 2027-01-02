'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { getUser, supabase, WCA_LINKING_ON } from '@/lib/supabase'
import { displayName } from '@/lib/auth/displayName'
import { takeNextAfterGoogle } from '@/lib/auth/nextPath'
import type { User } from '@supabase/supabase-js'
import WcaAccountCard from '@/components/WcaAccountCard'
import { useLang } from '@/context/LanguageContext'
import { fmtDate, promoUseBy, PROMO_USE_BY } from '@/lib/coaching/pricing'
import {
  ACTIVE_STATUSES, OPEN_STATUSES, fmtSessionTime, isBookingStatus, isLiveService, sessionsTotal,
} from '@/lib/coaching/status'
import { reviewableSessions } from '@/lib/reviews/rules'
import { eventsLabel } from '@/lib/coaching/events'
import { shownNextSession } from '@/lib/coaching/nextSession'

interface Purchase { course_slug: string; purchased_at: string }
interface Booking {
  id: string; service: string; status: string; booked_at: string
  wca_event?: string; available_days?: string[]; preferred_time?: string; amount_thb?: number
  video_link?: string; goal?: string
  meet_link?: string | null; session_at?: string | null; sessions_used?: number
}

const statusStyles: Record<string, { dot: string; badge: string; label: string }> = {
  pending:   { dot: 'bg-amber-400',  badge: 'bg-amber-400/10 text-amber-700 dark:text-amber-300 border-amber-500/30',    label: 'Pending'   },
  confirmed: { dot: 'bg-blue-400',   badge: 'bg-blue-400/10  text-blue-700 dark:text-blue-300 border-blue-500/30',     label: 'Confirmed' },
  ongoing:   { dot: 'bg-violet-400', badge: 'bg-violet-400/10 text-violet-700 dark:text-violet-300 border-violet-500/30', label: 'Ongoing'   },
  completed: { dot: 'bg-green-400',  badge: 'bg-green-400/10 text-green-700 dark:text-green-300 border-green-500/30',    label: 'Completed' },
  cancelled: { dot: 'bg-neutral-500',badge: 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700', label: 'Cancelled' },
}

// Grey placeholder block shown while the dashboard loads
function Sk({ className = '' }: { className?: string }) {
  return <div className={`motion-safe:animate-pulse bg-neutral-200 dark:bg-neutral-800 ${className}`} />
}

export default function DashboardPage() {
  const router = useRouter()
  const { lang } = useLang()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  // Next scheduled session per booking (null until read, or if it couldn't be read).
  const [upcoming, setUpcoming] = useState<Record<string, string> | null>(null)
  const [nameSaved, setNameSaved] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  // Sessions already reviewed, as "bookingId:sessionNumber". null = no review buttons
  // (still loading, or reviews aren't set up yet).
  const [reviewed, setReviewed] = useState<Set<string> | null>(null)

  useEffect(() => {
    getUser().then(async u => {
      if (!u) { router.replace('/login?next=/dashboard'); return }
      
      // Add this — get the session to ensure auth headers are attached
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login?next=/dashboard'); return }

      // Back from Google sign-in: go on to the page they signed in from.
      const after = takeNextAfterGoogle()
      if (after && after !== '/dashboard') { router.replace(after); return }

      const isAdmin = (u.app_metadata as Record<string, unknown>)?.is_admin === true
      if (isAdmin) { router.replace('/admin'); return }
      setUser(u)
      
      const [{ data: p }, { data: b }] = await Promise.all([
        supabase.from('course_purchases').select('course_slug, purchased_at').eq('user_id', u.id).order('purchased_at', { ascending: false }),
        supabase.from('coaching_bookings').select('*').eq('user_id', u.id).order('booked_at', { ascending: false }),
      ])
      setPurchases(p || [])
      setBookings(b || [])
      setLoading(false)

      // session_at stays on a Mastery Pack's first session, so read the next one.
      fetch('/api/my-sessions', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then((d: { next?: Record<string, string> } | null) => { if (d?.next) setUpcoming(d.next) })
        .catch(() => {})

      // Which done sessions already have a review (the table is server-only).
      try {
        const res = await fetch('/api/reviews/mine', { headers: { Authorization: `Bearer ${session.access_token}` } })
        const json = await res.json() as { available?: boolean; reviewed?: string[] }
        if (res.ok && json.available) setReviewed(new Set(json.reviewed ?? []))
      } catch { /* no review buttons this time */ }
    })
  }, [])

  async function saveName(name: string) {
    if (!name.trim()) return
    await supabase.auth.updateUser({ data: { full_name: name } })
    setUser(u => u ? { ...u, user_metadata: { ...u.user_metadata, full_name: name } } : u)
    setNameSaved(true)
    setTimeout(() => setNameSaved(false), 3000)
  }

  async function sendReset() {
    if (!user?.email) return
    await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: `${window.location.origin}/login` })
    setResetSent(true)
    setTimeout(() => setResetSent(false), 5000)
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.replace('/')
  }

  if (loading) return (
    <div role="status" aria-busy="true" className="bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <span className="sr-only">Loading your dashboard…</span>

      {/* Header */}
      <div className="border-b border-neutral-200 dark:border-neutral-800/60 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sk className="w-8 h-8 rounded-lg" />
            <Sk className="w-20 h-4 rounded" />
          </div>
          <Sk className="w-14 h-4 rounded" />
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-12 space-y-12">
        {/* Profile */}
        <div className="flex items-center gap-5">
          <Sk className="w-16 h-16 rounded-2xl shrink-0" />
          <div className="space-y-2.5 flex-1">
            <Sk className="h-6 w-48 max-w-full rounded" />
            <Sk className="h-4 w-60 max-w-full rounded" />
            <div className="flex gap-2 pt-1">
              <Sk className="h-6 w-32 rounded-full" />
              <Sk className="h-6 w-28 rounded-full" />
            </div>
          </div>
        </div>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Courses */}
        <div>
          <Sk className="h-5 w-32 mb-6 rounded" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map(i => <Sk key={i} className="h-40 rounded-2xl" />)}
          </div>
        </div>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Quick links */}
        <div>
          <Sk className="h-5 w-28 mb-5 rounded" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map(i => <Sk key={i} className="h-24 rounded-2xl" />)}
          </div>
        </div>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Bookings */}
        <div>
          <Sk className="h-5 w-48 mb-6 rounded" />
          <div className="space-y-3">
            {[0, 1, 2].map(i => <Sk key={i} className="h-20 rounded-2xl" />)}
          </div>
        </div>
      </div>
    </div>
  )

  const name = displayName(user?.user_metadata, user?.email)
  const initials = name.slice(0, 2).toUpperCase()
  const avatar = user?.user_metadata?.avatar_url as string | undefined
  const joined = new Date(user?.created_at || '').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

  return (
    <div className="bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100 transition-colors">
      <header className="border-b border-neutral-200 dark:border-neutral-800/60 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-indigo-600/15 border border-indigo-500/30 rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"/>
              </svg>
            </div>
            <span className="font-extrabold tracking-tight text-sm text-neutral-900 dark:text-white">NTP Cuber</span>
          </Link>
          <button onClick={handleSignOut} className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-500 hover:text-red-400 transition">
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12 space-y-12">
        {/* Profile */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-2xl font-black text-white shrink-0 overflow-hidden">
            {avatar ? <img src={avatar} className="w-full h-full object-cover" alt="avatar" /> : initials}
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white">{name}</h1>
            <p className="text-sm text-neutral-500 mt-0.5">{user?.email}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              <span className="bg-indigo-100 dark:bg-indigo-500/8 border border-indigo-200 dark:border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300 font-semibold px-3 py-1 rounded-full">Member since {joined}</span>
              <span className="bg-indigo-100 dark:bg-indigo-500/8 border border-indigo-200 dark:border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300 font-semibold px-3 py-1 rounded-full">{purchases.length} Course{purchases.length !== 1 ? 's' : ''} Owned</span>
            </div>
          </div>
        </div>

        {WCA_LINKING_ON && user && <WcaAccountCard initialIdentities={user.identities ?? []} lang={lang} />}

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Courses */}
        <section>
          <h2 className="text-lg font-bold mb-6 text-neutral-900 dark:text-white">📚 My Courses</h2>
          {purchases.length === 0 ? (
            <div className="text-center py-16 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-2xl bg-neutral-50 dark:bg-neutral-900/40">
              <div className="text-4xl mb-3">📭</div>
              <p className="text-neutral-600 dark:text-neutral-400 font-semibold mb-1">No courses yet</p>
              <Link href="/courses" className="inline-block mt-4 bg-indigo-600 hover:bg-indigo-500 transition px-6 py-3 rounded-xl font-bold text-sm text-white">Browse Courses</Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {purchases.map(p => {
                const label = p.course_slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
                const date = new Date(p.purchased_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                return (
                  <div key={p.course_slug} className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500/60 rounded-2xl p-5 transition">
                    <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-600/15 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4">📚</div>
                    <h3 className="font-bold text-sm mb-1 text-neutral-900 dark:text-white">{label}</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-500 mb-4">Purchased {date}</p>
                    <Link href={`/courses/${p.course_slug}`} className="block text-center text-xs font-bold py-2.5 rounded-xl bg-indigo-100 hover:bg-indigo-600 border border-indigo-200 dark:bg-indigo-600/15 dark:hover:bg-indigo-600 dark:border-indigo-500/30 hover:border-indigo-500 text-indigo-700 dark:text-indigo-300 hover:text-white transition">
                      Continue Learning →
                    </Link>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Quick links */}
        <section>
          <h2 className="text-lg font-bold mb-5 text-neutral-900 dark:text-white">Quick Links</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { href: '/coaching', icon: '🎯', label: 'Book Coaching' },
              { href: '/resources', icon: '📋', label: 'Algorithms' },
              { href: '/courses', icon: '🎓', label: 'All Courses' },
              { href: 'https://www.youtube.com/@NTPCuber', icon: '📺', label: 'YouTube', external: true },
            ].map(item => (
              <Link key={item.href} href={item.href} target={item.external ? '_blank' : undefined}
                className="flex flex-col items-center gap-2 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500/50 rounded-2xl p-5 transition text-center group">
                <span className="text-2xl group-hover:scale-110 transition-transform">{item.icon}</span>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{item.label}</span>
              </Link>
            ))}
          </div>
        </section>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Bookings */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">🎯 Coaching Bookings</h2>
            <Link href="/coaching" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition">Book Again →</Link>
          </div>
          {bookings.length === 0 ? (
            <div className="text-center py-14 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-2xl bg-neutral-50 dark:bg-neutral-900/40">
              <div className="text-4xl mb-3">📭</div>
              <p className="text-neutral-600 dark:text-neutral-400 font-semibold mb-1">No bookings yet</p>
              <Link href="/coaching" className="inline-block mt-4 bg-indigo-600 hover:bg-indigo-500 transition px-6 py-3 rounded-xl font-bold text-sm text-white">Book a Session</Link>
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map(b => {
                const s = statusStyles[b.status] || statusStyles.pending
                const date = new Date(b.booked_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
                // Promo bookings that are still open show their use-by date
                const status = isBookingStatus(b.status) ? b.status : null
                const useBy = status && OPEN_STATUSES.includes(status)
                  ? promoUseBy(b.service, b.amount_thb, b.booked_at)
                  : null
                // Live sessions that are scheduled or underway show the Meet link and time
                const showSession = !!status && ACTIVE_STATUSES.includes(status) && isLiveService(b.service)
                const total = sessionsTotal(b.service)
                const used = Math.min(b.sessions_used ?? 0, total)
                const showProgress = total > 1 && status !== 'cancelled' && status !== 'pending'
                const nextAt = showSession ? shownNextSession(b.id, b.session_at, upcoming, Date.now()) : null
                // One review per booking: a pack once all its sessions are done.
                const reviewable = reviewed ? reviewableSessions(b.status, b.sessions_used, total) : []
                return (
                  <div key={b.id} className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-10 h-10 shrink-0 bg-indigo-100 dark:bg-indigo-600/10 border border-indigo-200 dark:border-indigo-500/20 rounded-xl flex items-center justify-center text-lg">🎯</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-bold text-sm truncate text-neutral-900 dark:text-white">{b.service}</span>
                        <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full border ${s.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${s.dot} ${b.status === 'pending' ? 'animate-pulse' : ''}`} />
                          {s.label}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500">{date}</p>
                      {b.wca_event && <p className="text-xs text-neutral-500 mt-1">🏆 {eventsLabel(b.wca_event)}</p>}
                      {b.amount_thb && <p className="text-xs text-neutral-500 mt-1">💳 ฿{b.amount_thb}</p>}
                      {useBy && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200">
                          <span aria-hidden="true">📅</span>
                          {useBy === PROMO_USE_BY.pack
                            ? (lang === 'th'
                                ? `ราคาโปรโมชัน · เรียนให้ครบ 4 ครั้งภายใน ${fmtDate(useBy, 'th')}`
                                : `Promo price · complete all 4 sessions by ${fmtDate(useBy, 'en')}`)
                            : (lang === 'th'
                                ? `ราคาโปรโมชัน · ใช้สิทธิ์ภายใน ${fmtDate(useBy, 'th')}`
                                : `Promo price · use by ${fmtDate(useBy, 'en')}`)}
                        </p>
                      )}
                      {showProgress && (
                        <div className="mt-2 flex items-center gap-2.5">
                          <div className="h-1.5 w-28 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden" aria-hidden="true">
                            <div className="h-full rounded-full bg-violet-500" style={{ width: `${(used / total) * 100}%` }} />
                          </div>
                          <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                            {lang === 'th' ? `เรียนแล้ว ${used} จาก ${total} ครั้ง` : `${used} of ${total} sessions done`}
                          </span>
                        </div>
                      )}
                      {status === 'pending' && b.session_at && isLiveService(b.service) && (
                        <p className="mt-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                          <span aria-hidden="true">🗓️ </span>
                          {lang === 'th' ? 'เวลาที่จอง: ' : 'Requested time: '}
                          {fmtSessionTime(b.session_at, lang)}
                          <span className="font-normal text-neutral-500">
                            {lang === 'th' ? ' (เวลาไทย) · รอยืนยันการชำระเงิน' : ' (Bangkok time) · waiting for payment check'}
                          </span>
                        </p>
                      )}
                      {showSession && (nextAt || b.meet_link ? (
                        <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                          {nextAt && (
                            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                              <span aria-hidden="true">🗓️ </span>
                              {lang === 'th' ? 'คลาสถัดไป: ' : 'Next session: '}
                              {fmtSessionTime(nextAt, lang)}
                              <span className="font-normal text-neutral-500">{lang === 'th' ? ' (เวลาไทย)' : ' (Bangkok time)'}</span>
                            </p>
                          )}
                          {b.meet_link && (
                            <a href={b.meet_link} target="_blank" rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 self-start bg-indigo-600 hover:bg-indigo-500 transition px-4 py-2 rounded-xl font-bold text-xs text-white">
                              {lang === 'th' ? 'เข้าห้อง Google Meet ↗' : 'Join Google Meet ↗'}
                            </a>
                          )}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-neutral-500">
                          {lang === 'th' ? 'ลิงก์เข้าคลาสจะแสดงที่นี่เมื่อนัดเวลาแล้ว' : 'Your session link will appear here once it’s scheduled.'}
                        </p>
                      ))}
                      {reviewable.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {reviewable.map(n => {
                            const pack = total > 1
                            return reviewed?.has(`${b.id}:${n}`) ? (
                              <span key={n} className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 dark:text-green-400 px-3 py-1.5 rounded-xl border border-green-500/30 bg-green-500/10">
                                ✓ {lang === 'th' ? (pack ? 'รีวิวคอร์สแล้ว' : 'รีวิวแล้ว') : (pack ? 'Pack reviewed' : 'Reviewed')}
                              </span>
                            ) : (
                              <Link key={n} href={`/review?booking=${b.id}&session=${n}`}
                                className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl border border-amber-400/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-400/10 dark:text-amber-200 dark:hover:bg-amber-400/20 transition">
                                ★ {lang === 'th' ? (pack ? 'เขียนรีวิวคอร์สนี้' : 'เขียนรีวิว') : (pack ? 'Leave a review for your pack' : 'Leave a review')}
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                    {b.video_link && (
                      <a href={b.video_link} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition">Video ↗</a>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <div className="h-px bg-neutral-200 dark:bg-neutral-800" />

        {/* Settings */}
        <section>
          <h2 className="text-lg font-bold mb-5 text-neutral-900 dark:text-white">Account Settings</h2>
          <div className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5">
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase tracking-widest mb-2">Display Name</label>
              <div className="flex gap-3">
                <input defaultValue={name} id="settings-name" type="text"
                  className="flex-1 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 focus:border-indigo-500 outline-none px-4 py-3 rounded-xl text-sm text-neutral-900 dark:text-white placeholder-neutral-500 transition" />
                <button onClick={() => saveName((document.getElementById('settings-name') as HTMLInputElement)?.value)}
                  className="px-5 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-bold transition active:scale-95 text-white">
                  Save
                </button>
              </div>
              {nameSaved && <p className="text-xs text-green-600 dark:text-green-400 mt-2">Name updated ✓</p>}
            </div>
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
              <p className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-2">Password</p>
              <button onClick={sendReset} className="text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition font-semibold">
                Send password reset email →
              </button>
              {resetSent && <p className="text-xs text-green-600 dark:text-green-400 mt-2">Reset email sent ✓</p>}
            </div>
          </div>
        </section>

        <p className="text-center text-xs text-neutral-500 pb-4">© 2026 NTP Cuber</p>
      </main>
    </div>
  )
}
