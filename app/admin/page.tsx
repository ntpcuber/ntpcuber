'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase, getUser, WCA_LINKING_ON } from '@/lib/supabase'
import { wcaProfileUrl, type WcaAccount } from '@/lib/wca/account'
import { BEGINNER_COURSE_SLUG, COURSE_LESSONS } from '@/lib/beginnerCourse'
import type { CourseProgressRow } from '@/lib/courseProgress'
import {
  BOOKING_STATUSES as STATUSES, PAID_STATUSES, MEET_LINK_RE, fmtSessionTime, fromBangkokInput, isLiveService, sessionsTotal,
  toBangkokInput,
} from '@/lib/coaching/status'
import { eventsLabel } from '@/lib/coaching/events'
import { isReviewStatus, reviewLinkAction, reviewableSessions } from '@/lib/reviews/rules'

interface Booking {
  id: string; user_id?: string | null; name: string; email: string; service: string; wca_event?: string
  available_days?: string[]; booked_at: string; amount_thb?: number; status: string
  video_link?: string; preferred_time?: string; secondary_time?: string; goal?: string
  meet_link?: string | null; session_at?: string | null; sessions_used?: number
}
type BookingPatch = Partial<Pick<Booking, 'status' | 'meet_link' | 'session_at' | 'sessions_used'>>
/** What PATCH /api/admin/bookings/[id] sends back: the saved fields, plus any Calendar or review email problem. */
type BookingPatchReply = BookingPatch & { calendar_error?: string; review_error?: string }
interface Purchase { id: string; user_id: string; course_slug: string; purchased_at: string; amount_thb?: number; email?: string; userName?: string }
interface UserRow { user_id: string; name: string; email: string; joined: string; bookings: number; courses: number }

interface ProgressView {
  user_id: string; email: string; name: string; enrolled: string
  done: number[]; furthest: number | null; lastSeen: string | null
}

type Tab = 'bookings' | 'users' | 'courses' | 'progress' | 'reviews'

interface ReviewRow {
  id: string; booking_id: string | null; session_number: number | null
  status: 'requested' | 'pending' | 'approved' | 'hidden'
  rating: number | null; comment: string | null; comment_th: string | null
  show_name: boolean; display_name: string | null; service: string | null
  requested_at: string | null; submitted_at: string | null; approved_at: string | null; created_at: string
  student_name: string | null; student_email: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Bookings made from the test account, under the name "TestUser" (any capitals, spaces ignored). */
function isTestBooking(b: { name?: string | null }): boolean {
  return (b.name ?? '').replace(/\s+/g, '').toLowerCase() === 'testuser'
}

/** "today", "3 days ago", or a date for anything older than a month. */
function timeAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })
}

export default function AdminPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<Tab>('bookings')
  const [bookings, setBookings] = useState<Booking[]>([])
  const [users, setUsers] = useState<UserRow[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [progress, setProgress] = useState<CourseProgressRow[]>([])
  const [progressError, setProgressError] = useState('')
  const [progressSearch, setProgressSearch] = useState('')
  const [bookingSearch, setBookingSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [detail, setDetail] = useState<Booking | null>(null)
  const [grantEmail, setGrantEmail] = useState('')
  const [grantSlug, setGrantSlug] = useState('')
  const [grantAmount, setGrantAmount] = useState('')
  const [grantError, setGrantError] = useState('')
  const [grantOpen, setGrantOpen] = useState(false)
  const [toast, setToast] = useState('')
  // Last Google Calendar error per booking ('' = fine), shown with a Retry button.
  const [calendarErrors, setCalendarErrors] = useState<Record<string, string>>({})
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [reviews, setReviews] = useState<ReviewRow[]>([])
  // null = not loaded yet; false = the session_reviews table doesn't exist yet
  const [reviewsAvailable, setReviewsAvailable] = useState<boolean | null>(null)
  const [reviewsError, setReviewsError] = useState('')

  useEffect(() => {
    getUser().then(async u => {
      if (!u) { router.replace('/login?next=/admin'); return }
      const isAdmin = (u.app_metadata as Record<string,unknown>)?.is_admin === true
      if (!isAdmin) { router.replace('/'); return }
      setReady(true)
      await Promise.all([loadBookings(), loadUsers(), loadPurchases(), loadProgress(), loadReviews()])
    })
  }, [])

  function showToast(msg: string, ms = 3000) {
    setToast(msg)
    setTimeout(() => setToast(''), ms)
  }

  function selectTab(t: Tab) {
    setTab(t)
    setMobileNavOpen(false)
  }

  async function loadBookings() {
    const { data } = await supabase.from('coaching_bookings').select('*').order('booked_at', { ascending: false })
    setBookings(data || [])
  }
  async function loadUsers() {
    const { data: bk } = await supabase.from('coaching_bookings').select('user_id,name,email,booked_at').not('user_id','is',null)
    const { data: pu } = await supabase.from('course_purchases').select('user_id,purchased_at')
    const map: Record<string, UserRow> = {}
    ;(bk || []).forEach(b => {
      if (!map[b.user_id]) map[b.user_id] = { user_id: b.user_id, name: b.name, email: b.email, joined: b.booked_at, bookings: 0, courses: 0 }
      map[b.user_id].bookings++
    })
    ;(pu || []).forEach(p => {
      if (!map[p.user_id]) map[p.user_id] = { user_id: p.user_id, name: '—', email: '—', joined: p.purchased_at, bookings: 0, courses: 0 }
      map[p.user_id].courses++
    })

    // Fill in missing emails/names from Supabase Auth
    const missingIds = Object.values(map)
      .filter(u => u.email === '—')
      .map(u => u.user_id)

    if (missingIds.length > 0) {
      const { data: authUsers } = await adminFetch<{ id: string; email: string; name: string }[]>(
        '/api/admin/users', 'POST', { ids: missingIds },
      )
      if (authUsers) {
        authUsers.forEach(u => {
          if (!map[u.id]) return
          map[u.id].email = u.email
          map[u.id].name  = u.name
        })
      } else {
        showToast('Could not load user emails')
      }
    }

    setUsers(Object.values(map))
  }
  async function loadPurchases() {
    const { data } = await supabase.from('course_purchases').select('*').order('purchased_at', { ascending: false })
    const { data: bk } = await supabase.from('coaching_bookings').select('user_id,email,name').not('user_id','is',null)
    const userMap: Record<string,{email:string;name:string}> = {}
    ;(bk||[]).forEach(b => { userMap[b.user_id] = { email: b.email, name: b.name } })
    setPurchases((data||[]).map(p => ({ ...p, email: userMap[p.user_id]?.email||'—', userName: userMap[p.user_id]?.name||'—' })))
  }

  async function loadProgress() {
    const { data, error } = await supabase
      .from('course_progress')
      .select('user_id,course_slug,completed_lessons,last_lesson,last_seen_at')
      .eq('course_slug', BEGINNER_COURSE_SLUG)
    if (error) {
      setProgressError(
        error.code === '42P01' || error.code === 'PGRST205' || /course_progress/.test(error.message)
          ? 'The course_progress table doesn\u2019t exist yet. Run supabase/migrations/20261215000000_course_progress.sql in the Supabase SQL Editor.'
          : 'Could not load progress: ' + error.message,
      )
      return
    }
    setProgressError('')
    setProgress(data || [])
  }

  async function loadReviews() {
    const { data, error } = await adminFetch<{ available: boolean; reviews: ReviewRow[] }>('/api/admin/reviews', 'GET')
    if (error || !data) { setReviewsError('Could not load reviews: ' + (error ?? 'no response')); return }
    setReviewsError('')
    setReviewsAvailable(data.available)
    setReviews(data.reviews)
  }

  // Calls an admin-only server route with the current session token.
  // Returns the parsed JSON on success, or { error } with a readable message.
  async function adminFetch<T = unknown>(path: string, method: string, body?: unknown): Promise<{ data?: T; error?: string }> {
    const { data: { session } } = await supabase.auth.getSession()
    try {
      const res = await fetch(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) return { error: (json as { error?: string } | null)?.error ?? `Request failed (${res.status})` }
      return { data: json as T }
    } catch {
      return { error: 'Network error' }
    }
  }

  // Saves any of status / meet_link / session_at / sessions_used and merges the
  // server's answer (it may also move the status when the counter changes).
  async function updateBooking(id: string, patch: BookingPatch | { sync_calendar: true }, okMsg: string): Promise<boolean> {
    const { data, error } = await adminFetch<BookingPatchReply>(`/api/admin/bookings/${id}`, 'PATCH', patch)
    if (error || !data) { showToast('Update failed: ' + (error ?? 'no response')); return false }
    const { calendar_error: calendarError, review_error: reviewError, ...saved } = data
    setBookings(prev => prev.map(b => b.id === id ? { ...b, ...saved } : b))
    setDetail(d => d?.id === id ? { ...d, ...saved } : d)
    setCalendarErrors(prev => ({ ...prev, [id]: calendarError ?? '' }))
    if (calendarError) showToast('Saved, but Google Calendar failed: ' + calendarError, 8000)
    else if (reviewError) showToast('Saved, but ' + reviewError.charAt(0).toLowerCase() + reviewError.slice(1), 10000)
    else showToast(okMsg)
    // A session marked done may have asked for a review.
    if ('sessions_used' in patch || 'status' in patch) loadReviews()
    return true
  }

  function updateStatus(id: string, status: string) {
    return updateBooking(id, { status }, 'Status → ' + status)
  }

  async function grantCourse() {
    setGrantError('')
    if (!grantEmail || !grantSlug) { setGrantError('Email and slug required'); return }
    const { error } = await adminFetch('/api/admin/purchases', 'POST', {
      email: grantEmail,
      slug: grantSlug,
      amount_thb: grantAmount ? parseInt(grantAmount) : null,
    })
    if (error) { setGrantError(error); return }
    setGrantOpen(false); setGrantEmail(''); setGrantSlug(''); setGrantAmount('')
    showToast(`Course "${grantSlug}" granted`)
    await Promise.all([loadPurchases(), loadUsers()])
  }

  async function revokePurchase(id: string) {
    if (!confirm('Revoke this course purchase?')) return
    const { error } = await adminFetch(`/api/admin/purchases/${id}`, 'DELETE')
    if (error) { showToast('Revoke failed: ' + error); return }
    showToast('Purchase revoked')
    await Promise.all([loadPurchases(), loadUsers()])
  }

  const filteredBookings = bookings.filter(b => {
    const q = bookingSearch.toLowerCase()
    return (!q || [b.name,b.email,b.service,b.wca_event].some(v => v?.toLowerCase().includes(q))) && (!statusFilter || b.status === statusFilter)
  })

  // One row per student enrolled in the beginner course (or with saved progress).
  const progressViews: ProgressView[] = (() => {
    const userById = Object.fromEntries(users.map(u => [u.user_id, u]))
    const byUser: Record<string, ProgressView> = {}
    const view = (id: string, enrolled: string): ProgressView =>
      byUser[id] ??= {
        user_id: id, email: userById[id]?.email ?? '—', name: userById[id]?.name ?? '—',
        enrolled, done: [], furthest: null, lastSeen: null,
      }
    purchases.filter(p => p.course_slug === BEGINNER_COURSE_SLUG).forEach(p => view(p.user_id, p.purchased_at))
    progress.forEach(r => {
      const v = view(r.user_id, r.last_seen_at)
      v.done = r.completed_lessons.filter(i => i >= 0 && i < COURSE_LESSONS.length)
      v.furthest = Math.max(r.last_lesson ?? -1, ...v.done, -1)
      if (v.furthest < 0) v.furthest = null
      v.lastSeen = r.last_seen_at
    })
    return Object.values(byUser).sort((a, b) =>
      a.lastSeen && b.lastSeen ? b.lastSeen.localeCompare(a.lastSeen)
        : a.lastSeen ? -1 : b.lastSeen ? 1 : b.enrolled.localeCompare(a.enrolled))
  })()
  const filteredProgress = progressViews.filter(v => {
    const q = progressSearch.toLowerCase()
    return !q || [v.email, v.name].some(x => x.toLowerCase().includes(q))
  })
  const progressStarted = progressViews.filter(v => v.lastSeen).length
  const progressFinished = progressViews.filter(v => v.done.length === COURSE_LESSONS.length).length
  const progressActiveWeek = progressViews.filter(v => v.lastSeen && Date.now() - new Date(v.lastSeen).getTime() < 7 * DAY_MS).length

  const statTotal = bookings.length
  const statPending = bookings.filter(b => b.status === 'pending').length
  // Money from bookings whose payment was checked (confirmed, ongoing or completed).
  // Cancelled bookings and pending ones (receipt not checked yet) don't count, and
  // neither do bookings from the test account (booked under the name "TestUser").
  const statRevenue = bookings
    .filter(b => (PAID_STATUSES as readonly string[]).includes(b.status) && !isTestBooking(b))
    .reduce((s, b) => s + (b.amount_thb || 0), 0)

  if (!ready) return (
    <div className="flex items-center justify-center h-screen bg-white text-neutral-900 dark:bg-[#080909] dark:text-[#d4d8d8]">
      <div className="w-7 h-7 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  const statusBadgeClass: Record<string,string> = {
    pending:   'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
    confirmed: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
    ongoing:   'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/30',
    completed: 'bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30',
    cancelled: 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700',
  }

  return (
    <div className="flex min-h-screen bg-white text-neutral-900 dark:bg-[#080909] dark:text-[#d4d8d8] font-sans text-sm transition-colors">

      {/* Mobile backdrop — closes drawer on outside tap */}
      {mobileNavOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setMobileNavOpen(false)} />
      )}

      {/* Sidebar — fixed drawer on mobile, sticky column on md+ */}
      <aside
        className={`
          w-64 sm:w-52 min-h-screen bg-neutral-100 border-r border-neutral-200 dark:bg-[#0e1010] dark:border-[#1a1f1f]
          flex flex-col py-6 shrink-0 h-screen overflow-y-auto z-50
          fixed md:sticky top-0 left-0 transition-transform duration-200 ease-out
          ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0
        `}
      >
        <div className="px-5 pb-6 border-b border-neutral-200 dark:border-[#1a1f1f] mb-4 flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-green-600 dark:text-green-400 uppercase mb-1">⬡ Admin Console</p>
            <p className="text-[15px] font-bold text-neutral-900 dark:text-white">NTP Cuber</p>
            <Link href="/" className="flex items-center gap-1 mt-3 text-[10px] font-bold text-neutral-500 hover:text-indigo-500 dark:hover:text-indigo-400 transition uppercase tracking-widest">
              ← Back to Website
            </Link>
          </div>
          {/* Close button — mobile only */}
          <button
            onClick={() => setMobileNavOpen(false)}
            className="md:hidden p-1 -mt-1 -mr-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            aria-label="Close menu"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {(['bookings','users','courses','progress','reviews'] as Tab[]).map(t => (
          <button key={t} onClick={() => selectTab(t)}
            className={`flex items-center gap-2 px-5 py-2.5 text-[13px] font-medium border-l-2 transition-all ${tab === t ? 'text-green-600 border-green-500 bg-green-500/10 dark:text-green-400 dark:border-green-400 dark:bg-green-400/6' : 'text-neutral-500 border-transparent hover:text-neutral-900 dark:text-[#7c8787] dark:hover:text-[#d4d8d8]'}`}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
            <span className={`ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded ${tab === t ? 'bg-green-500/15 text-green-600 dark:bg-green-400/15 dark:text-green-400' : 'bg-neutral-200 text-neutral-500 dark:bg-[#242b2b] dark:text-[#7c8787]'}`}>
              {t === 'bookings' ? bookings.length : t === 'users' ? users.length : t === 'courses' ? purchases.length : t === 'reviews' ? reviews.filter(r => r.status === 'pending').length : progressStarted}
            </span>
          </button>
        ))}
        <div className="mt-auto px-5 pt-4 border-t border-neutral-200 dark:border-[#1a1f1f]">
          <button onClick={() => supabase.auth.signOut().then(() => router.replace('/'))}
            className="w-full text-[11px] text-neutral-500 hover:text-neutral-900 border border-neutral-300 rounded-lg py-2 transition dark:text-[#7c8787] dark:hover:text-[#d4d8d8] dark:border-[#242b2b]">
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="h-[52px] bg-neutral-100 border-b border-neutral-200 flex items-center justify-between px-4 sm:px-7 shrink-0 dark:bg-[#0e1010] dark:border-[#1a1f1f]">
          <div className="flex items-center gap-3 min-w-0">
            {/* Hamburger — mobile only */}
            <button
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-1.5 -ml-1.5 text-neutral-600 dark:text-neutral-300"
              aria-label="Open menu"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="font-semibold text-[13px] capitalize text-neutral-900 dark:text-[#d4d8d8] truncate">{tab}</span>
          </div>
          <span className="hidden sm:inline font-mono text-[10px] text-neutral-500 dark:text-[#7c8787] shrink-0">{new Date().toLocaleString('en-GB', { dateStyle:'medium', timeStyle:'short' })}</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-7">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-7">
            {[['Total Bookings', statTotal, 'all time', 'neutral'],['Pending', statPending, 'needs action', 'text-amber-700 dark:text-amber-500'],['Users', users.length, 'registered', 'neutral'],['Revenue', statRevenue ? '฿'+statRevenue.toLocaleString() : '฿0', 'confirmed bookings', 'text-green-700 dark:text-green-500']].map(([label, val, sub, color]) => (
              <div key={label as string} className="bg-neutral-100 border border-neutral-200 rounded-[10px] p-4 sm:p-5 dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                <p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-2 dark:text-[#7c8787]">{label}</p>
                <p className={`text-[20px] sm:text-[26px] font-bold leading-none ${color === 'neutral' ? 'text-neutral-900 dark:text-[#d4d8d8]' : color}`}>{val}</p>
                <p className="text-[11px] text-neutral-500 mt-1 dark:text-[#7c8787]">{sub}</p>
              </div>
            ))}
          </div>

          {/* Bookings */}
          {tab === 'bookings' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 dark:text-[#7c8787]">All Coaching Bookings</span>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input value={bookingSearch} onChange={e => setBookingSearch(e.target.value)} placeholder="Search…"
                    className="bg-white border border-neutral-300 text-neutral-900 dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8] px-3 py-1.5 rounded-lg text-[12px] outline-none focus:border-green-500 w-full sm:w-48" />
                  <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                    className="bg-white border border-neutral-300 text-neutral-900 dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8] px-2 py-1.5 rounded-lg text-[10px] font-mono w-full sm:w-auto">
                    <option value="">All</option>
                    {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="bg-neutral-100 border border-neutral-200 rounded-[10px] overflow-hidden dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-[#1a1f1f]">
                        {['Name / Email','Service','Event','Days','Booked','Amount','Status',''].map(h => (
                          <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#7c8787]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBookings.length === 0 ? (
                        <tr><td colSpan={8} className="text-center py-10 text-neutral-500 font-mono text-[11px] dark:text-[#7c8787]">No bookings found</td></tr>
                      ) : filteredBookings.map(b => (
                        <tr key={b.id} className="border-b border-neutral-200 hover:bg-neutral-200/60 cursor-pointer dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]" onClick={() => setDetail(b)}>
                          <td className="px-4 py-3"><p className="font-semibold text-neutral-900 text-[13px] dark:text-white">{b.name}</p><p className="font-mono text-[11px] text-neutral-500 dark:text-[#7c8787]">{b.email}</p></td>
                          <td className="px-4 py-3 text-[13px] text-neutral-800 dark:text-[#d4d8d8]">
                            {b.service}
                            {(sessionsTotal(b.service) > 1 || b.meet_link) && (
                              <p className="font-mono text-[10px] text-neutral-500 dark:text-[#7c8787] mt-0.5">
                                {sessionsTotal(b.service) > 1 && `${b.sessions_used ?? 0}/${sessionsTotal(b.service)} sessions`}
                                {sessionsTotal(b.service) > 1 && b.meet_link && ' · '}
                                {b.meet_link && 'Meet link ✓'}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{eventsLabel(b.wca_event) || '—'}</td>
                          <td className="px-4 py-3 text-[11px] text-neutral-500 dark:text-[#7c8787]">{b.available_days?.join(', ') || '—'}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{new Date(b.booked_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit'})}</td>
                          <td className="px-4 py-3 font-mono text-green-600 dark:text-green-400">{b.amount_thb ? '฿'+b.amount_thb : '—'}</td>
                          <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                            <select value={b.status} onChange={e => updateStatus(b.id, e.target.value)}
                              className="bg-white border border-neutral-300 text-neutral-900 font-mono text-[10px] px-2 py-1 rounded-md dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]">
                              {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={e => { e.stopPropagation(); setDetail(b) }}
                              className="px-2 py-1 border border-neutral-300 rounded-md text-[10px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#7c8787] dark:hover:text-[#d4d8d8]">Detail</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Reviews */}
          {tab === 'reviews' && (
            <ReviewsPanel
              reviews={reviews}
              available={reviewsAvailable}
              loadError={reviewsError}
              adminFetch={adminFetch}
              showToast={showToast}
              onChange={(id, patch) => setReviews(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r))}
              reload={loadReviews}
            />
          )}

          {/* Users */}
          {tab === 'users' && (
            <div className="bg-neutral-100 border border-neutral-200 rounded-[10px] overflow-hidden dark:bg-[#0e1010] dark:border-[#1a1f1f]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-[#1a1f1f]">
                      {['Email','Name','Joined','Bookings','Courses',''].map(h => (
                        <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#7c8787]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map(u => (
                      <tr key={u.user_id} className="border-b border-neutral-200 hover:bg-neutral-200/60 dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]">
                        <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{u.email}</td>
                        <td className="px-4 py-3 text-[13px] text-neutral-900 dark:text-[#d4d8d8]">{u.name}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{new Date(u.joined).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit'})}</td>
                        <td className="px-4 py-3 font-mono text-amber-600 dark:text-amber-400">{u.bookings}</td>
                        <td className="px-4 py-3 font-mono text-green-600 dark:text-green-400">{u.courses}</td>
                        <td className="px-4 py-3">
                          <button onClick={() => { setGrantEmail(u.email); setGrantOpen(true); setTab('courses') }}
                            className="px-2 py-1 border border-neutral-300 rounded-md text-[10px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#7c8787] dark:hover:text-[#d4d8d8]">Grant Course</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Courses */}
          {tab === 'courses' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 dark:text-[#7c8787]">Course Purchases</span>
                <button onClick={() => setGrantOpen(true)}
                  className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-green-400/12 border border-green-400/30 text-green-700 dark:text-green-400 rounded-lg text-[12px] font-semibold w-full sm:w-auto">
                  + Grant Course
                </button>
              </div>
              <div className="bg-neutral-100 border border-neutral-200 rounded-[10px] overflow-hidden dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-[#1a1f1f]">
                        {['User','Course','Purchased','Amount',''].map(h => (
                          <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#7c8787]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {purchases.map(p => (
                        <tr key={p.id} className="border-b border-neutral-200 hover:bg-neutral-200/60 dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]">
                          <td className="px-4 py-3"><p className="font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{p.email}</p><p className="text-[11px] text-neutral-500 dark:text-[#7c8787]">{p.userName}</p></td>
                          <td className="px-4 py-3 font-mono text-[12px] text-green-600 dark:text-green-400">{p.course_slug}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{new Date(p.purchased_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit'})}</td>
                          <td className="px-4 py-3 font-mono text-green-600 dark:text-green-400">{p.amount_thb ? '฿'+p.amount_thb : '—'}</td>
                          <td className="px-4 py-3">
                            <button onClick={() => revokePurchase(p.id)} className="px-2 py-1 bg-red-100 border border-red-300 text-red-600 rounded-md text-[10px] dark:bg-red-400/10 dark:border-red-400/30 dark:text-red-400">Revoke</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Progress */}
          {tab === 'progress' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 dark:text-[#7c8787]">3x3 Beginner Course · Student Progress</span>
                <input value={progressSearch} onChange={e => setProgressSearch(e.target.value)} placeholder="Search…"
                  className="bg-white border border-neutral-300 text-neutral-900 dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8] px-3 py-1.5 rounded-lg text-[12px] outline-none focus:border-green-500 w-full sm:w-48" />
              </div>

              {progressError ? (
                <div className="bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 rounded-[10px] p-4 text-[12px]">{progressError}</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                    {([
                      ['Enrolled', progressViews.length, 'signed up'],
                      ['Started', progressStarted, 'opened the course'],
                      ['Finished', progressFinished, `all ${COURSE_LESSONS.length} lessons`],
                      ['Active', progressActiveWeek, 'last 7 days'],
                    ] as [string, number, string][]).map(([label, val, sub]) => (
                      <div key={label} className="bg-white border border-neutral-200 rounded-[10px] px-4 py-3 dark:bg-[#080909] dark:border-[#1a1f1f]">
                        <p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 dark:text-[#7c8787]">{label}</p>
                        <p className="text-[20px] font-bold text-neutral-900 dark:text-[#d4d8d8] leading-tight">{val}</p>
                        <p className="text-[10px] text-neutral-500 dark:text-[#7c8787]">{sub}</p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-neutral-100 border border-neutral-200 rounded-[10px] overflow-hidden dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] border-collapse">
                        <thead>
                          <tr className="border-b border-neutral-200 dark:border-[#1a1f1f]">
                            {['Student','Progress','Lessons','Furthest lesson','Last active'].map(h => (
                              <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#7c8787]">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredProgress.length === 0 ? (
                            <tr><td colSpan={5} className="text-center py-10 text-neutral-500 font-mono text-[11px] dark:text-[#7c8787]">No students found</td></tr>
                          ) : filteredProgress.map(v => {
                            const pct = Math.round(v.done.length / COURSE_LESSONS.length * 100)
                            const finished = v.done.length === COURSE_LESSONS.length
                            return (
                              <tr key={v.user_id} className="border-b border-neutral-200 hover:bg-neutral-200/60 dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]">
                                <td className="px-4 py-3"><p className="font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{v.email}</p><p className="text-[11px] text-neutral-500 dark:text-[#7c8787]">{v.name}</p></td>
                                <td className="px-4 py-3 w-44">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-1.5 rounded-full bg-neutral-200 dark:bg-[#242b2b] overflow-hidden">
                                      <div className={`h-full ${finished ? 'bg-green-500' : 'bg-indigo-500'}`} style={{ width: `${pct}%` }} />
                                    </div>
                                    <span className={`font-mono text-[11px] ${finished ? 'text-green-600 dark:text-green-400' : 'text-neutral-700 dark:text-[#d4d8d8]'}`}>{v.done.length}/{COURSE_LESSONS.length}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex gap-1">
                                    {COURSE_LESSONS.map(l => (
                                      <span key={l.id} title={l.title.en}
                                        className={`w-3 h-3 rounded-[3px] ${v.done.includes(l.id) ? 'bg-green-500' : 'bg-neutral-300 dark:bg-[#242b2b]'}`} />
                                    ))}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-[12px] text-neutral-800 dark:text-[#d4d8d8]">
                                  {v.furthest === null ? <span className="text-neutral-500 dark:text-[#7c8787]">—</span> : COURSE_LESSONS[v.furthest].title.en}
                                </td>
                                <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">
                                  {v.lastSeen ? timeAgo(v.lastSeen) : <span className="text-neutral-500 dark:text-[#7c8787]">not opened yet</span>}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] text-neutral-500 dark:text-[#7c8787]">
                    Progress saved before this tab existed stays in each student&apos;s browser until they next open the course.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Detail modal */}
      {detail && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-7 w-full max-w-lg max-h-[90vh] overflow-y-auto dark:bg-[#0e1010] dark:border-[#242b2b]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-5">
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-neutral-900 dark:text-white truncate">{detail.name}</p>
                <p className="font-mono text-[11px] text-neutral-500 dark:text-[#7c8787] truncate">{detail.email}</p>
              </div>
              <button onClick={() => setDetail(null)} className="shrink-0 ml-3 text-neutral-500 hover:text-neutral-900 dark:text-[#7c8787] dark:hover:text-[#d4d8d8] text-lg">✕</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12px] mb-5">
              {[['Service', detail.service],['WCA Event', eventsLabel(detail.wca_event)||'—'],['Days', detail.available_days?.join(', ')||'—'],['Pref. Time', detail.preferred_time||'—'],['Alt. Time', detail.secondary_time||'—'],['Amount', detail.amount_thb ? '฿'+detail.amount_thb : '—'],['Goal', detail.goal||'—'],['Booked', new Date(detail.booked_at).toLocaleString('en-GB')]].map(([k,v]) => (
                <div key={k} className="min-w-0"><p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#7c8787]">{k}</p><p className="text-neutral-800 dark:text-[#d4d8d8] break-words">{v}</p></div>
              ))}
              {detail.video_link && (
                <div><p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#7c8787]">Video</p><a href={detail.video_link} target="_blank" className="text-green-600 dark:text-green-400">Open ↗</a></div>
              )}
              {WCA_LINKING_ON && <WcaField key={detail.id} userId={detail.user_id} adminFetch={adminFetch} />}
            </div>
            <SessionEditor
              key={`${detail.id}|${detail.meet_link ?? ''}|${detail.session_at ?? ''}`}
              booking={detail}
              onSave={updateBooking}
              calendarError={calendarErrors[detail.id] ?? ''}
            />
            {sessionsTotal(detail.service) > 1 && isLiveService(detail.service) && (
              <PackWeeks
                key={`${detail.id}|${detail.session_at ?? ''}|${detail.sessions_used ?? 0}|${detail.status}`}
                booking={detail}
                adminFetch={adminFetch}
                onCalendarError={msg => setCalendarErrors(prev => ({ ...prev, [detail.id]: msg }))}
                showToast={showToast}
              />
            )}
            <ReviewLinks
              booking={detail}
              reviews={reviews}
              available={reviewsAvailable}
              adminFetch={adminFetch}
              showToast={showToast}
              reload={loadReviews}
            />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-neutral-200 dark:border-[#1a1f1f]">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] uppercase text-neutral-500 dark:text-[#7c8787]">Status</span>
                <select value={detail.status} onChange={e => updateStatus(detail.id, e.target.value)}
                  className="bg-white border border-neutral-300 text-neutral-900 font-mono text-[10px] px-2 py-1 rounded-md dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]">
                  {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
                </select>
              </div>
              <button onClick={() => setDetail(null)} className="px-3 py-1.5 border border-neutral-300 rounded-lg text-[12px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#7c8787] dark:hover:text-[#d4d8d8] w-full sm:w-auto">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Grant modal */}
      {grantOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setGrantOpen(false)}>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-7 w-full max-w-md max-h-[90vh] overflow-y-auto dark:bg-[#0e1010] dark:border-[#242b2b]" onClick={e => e.stopPropagation()}>
            <p className="text-[15px] font-bold text-neutral-900 dark:text-white mb-1">Grant Course Access</p>
            <p className="text-[12px] text-neutral-500 dark:text-[#7c8787] mb-5">Find user by email, then assign a course slug.</p>
            {([
              { label: 'User Email',            val: grantEmail,  setter: setGrantEmail,  placeholder: 'student@email.com', type: 'email'  },
              { label: 'Course Slug',            val: grantSlug,   setter: setGrantSlug,   placeholder: '3x3-beginner',      type: 'text'   },
              { label: 'Amount (฿) — optional', val: grantAmount, setter: setGrantAmount, placeholder: '200',               type: 'number' },
            ] as { label: string; val: string; setter: (v: string) => void; placeholder: string; type: string }[]).map(({ label, val, setter, placeholder, type }) => (
              <div key={label} className="mb-4">
                <label className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#7c8787]">{label}</label>
                <input type={type} value={val} onChange={e => setter(e.target.value)} placeholder={placeholder}
                  className="bg-white border border-neutral-300 text-neutral-900 px-3 py-2 rounded-lg text-[13px] outline-none focus:border-green-500 w-full dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]" />
              </div>
            ))}
            {grantError && <p className="text-red-600 font-mono text-[11px] mb-3 dark:text-red-400">{grantError}</p>}
            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button onClick={() => setGrantOpen(false)} className="px-3 py-1.5 border border-neutral-300 text-neutral-500 hover:text-neutral-900 rounded-lg text-[12px] dark:border-[#242b2b] dark:text-[#7c8787] dark:hover:text-[#d4d8d8]">Cancel</button>
              <button onClick={grantCourse} className="px-4 py-1.5 bg-green-100 border border-green-300 text-green-700 rounded-lg text-[12px] font-semibold dark:bg-green-400/12 dark:border-green-400/30 dark:text-green-400">Grant Access</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-4 sm:right-6 left-4 sm:left-auto bg-white border border-neutral-200 text-green-700 font-mono text-[11px] px-4 py-2.5 rounded-lg z-50 shadow-xl dark:bg-[#111] dark:border-[#242b2b] dark:text-green-400 text-center sm:text-left">
          {toast}
        </div>
      )}
    </div>
  )
}
// Meet link, session time and the sessions counter, inside the booking detail modal.
// Keyed by booking id, so the drafts reset when another booking is opened.
function SessionEditor({ booking, onSave, calendarError }: {
  booking: Booking
  onSave: (id: string, patch: BookingPatch | { sync_calendar: true }, okMsg: string) => Promise<boolean>
  calendarError: string
}) {
  const [link, setLink] = useState(booking.meet_link ?? '')
  const [time, setTime] = useState(toBangkokInput(booking.session_at))
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const total = sessionsTotal(booking.service)
  const used = booking.sessions_used ?? 0
  const live = isLiveService(booking.service)
  const dirty = link.trim() !== (booking.meet_link ?? '') || time !== toBangkokInput(booking.session_at)

  async function save() {
    setErr('')
    const trimmed = link.trim()
    if (trimmed && !MEET_LINK_RE.test(trimmed)) { setErr('Paste a Google Meet link, e.g. https://meet.google.com/abc-defg-hij'); return }
    // Send only what changed: resending an unchanged session time that has already
    // passed would make the server add a second session at that time and refuse it.
    const patch: BookingPatch = {}
    if (trimmed !== (booking.meet_link ?? '')) patch.meet_link = trimmed || null
    if (time !== toBangkokInput(booking.session_at)) patch.session_at = fromBangkokInput(time) || null
    setSaving(true)
    const ok = await onSave(booking.id, patch, 'Session details saved')
    setSaving(false)
    if (ok) setLink(trimmed)
  }

  async function retryCalendar() {
    setSaving(true)
    await onSave(booking.id, { sync_calendar: true }, 'Google Calendar synced')
    setSaving(false)
  }

  async function step(delta: number) {
    setSaving(true)
    await onSave(booking.id, { sessions_used: used + delta }, `Sessions → ${used + delta}/${total}`)
    setSaving(false)
  }

  const inputCls = 'bg-white border border-neutral-300 text-neutral-900 px-3 py-2 rounded-lg text-[13px] outline-none focus:border-green-500 w-full dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]'
  const labelCls = 'font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#7c8787]'
  const btnCls = 'w-8 h-8 border border-neutral-300 rounded-lg text-[14px] font-bold text-neutral-700 hover:text-neutral-900 disabled:opacity-40 dark:border-[#242b2b] dark:text-[#d4d8d8] dark:hover:text-white'

  return (
    <div className="pt-4 mb-5 border-t border-neutral-200 dark:border-[#1a1f1f] space-y-4">
      {live && (
        <>
          <div>
            <label className={labelCls} htmlFor="meet-link">Google Meet link</label>
            <input id="meet-link" type="url" value={link} onChange={e => setLink(e.target.value)}
              placeholder="https://meet.google.com/abc-defg-hij" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="session-at">Session date &amp; time (Bangkok)</label>
            <input id="session-at" type="datetime-local" value={time} onChange={e => setTime(e.target.value)} className={inputCls} />
          </div>
          {err && <p className="text-red-600 font-mono text-[11px] dark:text-red-400">{err}</p>}
          {calendarError && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
              <p className="text-[11px] text-amber-800 dark:text-amber-200 break-words">Google Calendar: {calendarError}</p>
              <button onClick={retryCalendar} disabled={saving}
                className="shrink-0 px-3 py-1 border border-amber-400 rounded-lg text-[11px] font-semibold text-amber-800 disabled:opacity-40 dark:text-amber-200">
                Retry
              </button>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-neutral-500 dark:text-[#7c8787]">Shown on the student&apos;s dashboard while the booking is confirmed or ongoing. Confirming a booking creates the Google Calendar event and Meet link.</p>
            <button onClick={save} disabled={!dirty || saving}
              className="shrink-0 px-4 py-1.5 bg-green-100 border border-green-300 text-green-700 rounded-lg text-[12px] font-semibold disabled:opacity-40 dark:bg-green-400/12 dark:border-green-400/30 dark:text-green-400">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </>
      )}
      {total > 1 && (
        <div>
          <span className={labelCls}>Sessions done</span>
          <div className="flex items-center gap-3">
            <button onClick={() => step(-1)} disabled={saving || used <= 0} className={btnCls} aria-label="One session fewer">−</button>
            <span className="font-mono text-[15px] font-bold text-neutral-900 dark:text-white min-w-[3ch] text-center">{used}/{total}</span>
            <button onClick={() => step(1)} disabled={saving || used >= total} className={btnCls} aria-label="One more session done">+</button>
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-[#7c8787] mt-1.5">Status follows the counter: some done → ongoing, all done → completed.</p>
        </div>
      )}
    </div>
  )
}

type AdminFetch = <T = unknown>(path: string, method: string, body?: unknown) => Promise<{ data?: T; error?: string }>
type SkipReason = 'taken' | 'time_off' | 'past_use_by'
interface PackWeeksInfo { upcoming: string[]; toAdd: number }
interface AddWeeksReply { added: string[]; skipped: { start: string; reason: SkipReason }[]; upcoming: string[]; calendar_error?: string }

const SKIP_REASON: Record<SkipReason, string> = {
  taken: 'another student has this time',
  time_off: 'a day off',
  past_use_by: 'after the promo use-by date',
}

// The student's linked WCA account, read on the server from the WCA sign-in itself.
function WcaField({ userId, adminFetch }: { userId?: string | null; adminFetch: AdminFetch }) {
  const [wca, setWca] = useState<WcaAccount | null | 'loading' | 'error'>('loading')

  useEffect(() => {
    if (!userId) return
    let current = true
    adminFetch<{ wca?: WcaAccount | null }[]>('/api/admin/users', 'POST', { ids: [userId] }).then(({ data }) => {
      if (!current) return
      const found = data?.[0]?.wca
      setWca(found === undefined ? 'error' : found)
    })
    return () => { current = false }
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-w-0">
      <p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#7c8787]">WCA ID</p>
      {userId && wca && typeof wca === 'object' && wca.wcaId ? (
        <a href={wcaProfileUrl(wca.wcaId)} target="_blank" rel="noopener noreferrer" className="text-green-600 dark:text-green-400">{wca.wcaId} ↗</a>
      ) : (
        <p className="text-neutral-800 dark:text-[#d4d8d8]">
          {!userId ? 'Booked without an account'
            : wca === 'loading' ? '…'
            : wca === 'error' ? 'Could not load'
            : wca === null ? 'Not linked'
            : 'Linked, no WCA ID yet'}
        </p>
      )}
    </div>
  )
}

// Mastery Pack: the weeks held in the calendar, and "Add remaining weeks" for
// packs booked before the site held all four weeks at booking time.
function PackWeeks({ booking, adminFetch, onCalendarError, showToast }: {
  booking: Booking
  adminFetch: AdminFetch
  onCalendarError: (msg: string) => void
  showToast: (msg: string, ms?: number) => void
}) {
  const [info, setInfo] = useState<PackWeeksInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [adding, setAdding] = useState(false)
  const [notHeld, setNotHeld] = useState<AddWeeksReply['skipped']>([])

  useEffect(() => {
    let cancelled = false
    adminFetch<PackWeeksInfo>(`/api/admin/bookings/${booking.id}/weeks`, 'GET').then(({ data, error }) => {
      if (cancelled) return
      if (data) setInfo(data)
      else setLoadError(error ?? 'no response')
    })
    return () => { cancelled = true }
  }, [booking.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const invites = booking.status === 'confirmed' || booking.status === 'ongoing'
  const open = booking.status !== 'cancelled' && booking.status !== 'completed'

  async function addWeeks() {
    if (!info) return
    const n = info.toAdd
    const weeks = `${n} more week${n === 1 ? '' : 's'}`
    const question = invites
      ? `Hold ${weeks} at the same day and time?\n\nThis booking is ${booking.status}, so the student gets a Google Calendar invite email for each new week straight away.`
      : `Hold ${weeks} at the same day and time?\n\nThe student gets the Calendar invites when you confirm the booking.`
    if (!confirm(question)) return
    setAdding(true)
    const { data, error } = await adminFetch<AddWeeksReply>(`/api/admin/bookings/${booking.id}/weeks`, 'POST')
    setAdding(false)
    if (error || !data) { showToast('Adding weeks failed: ' + (error ?? 'no response'), 8000); return }
    setInfo({ upcoming: data.upcoming, toAdd: Math.max(0, n - data.added.length) })
    setNotHeld(data.skipped)
    onCalendarError(data.calendar_error ?? '')
    const msg = data.added.length
      ? `Held ${data.added.length} more week${data.added.length === 1 ? '' : 's'}`
      : 'No weeks held'
    if (data.calendar_error) showToast(`${msg}, but Google Calendar failed: ${data.calendar_error}`, 8000)
    else showToast(msg)
  }

  const labelCls = 'font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#7c8787]'

  return (
    <div className="pt-4 mb-5 border-t border-neutral-200 dark:border-[#1a1f1f] space-y-2">
      <span className={labelCls}>Upcoming weeks held</span>
      {loadError ? (
        <p className="text-red-600 font-mono text-[11px] dark:text-red-400">Couldn&apos;t load the held weeks: {loadError}</p>
      ) : !info ? (
        <p className="text-[12px] text-neutral-500 dark:text-[#7c8787]">Loading…</p>
      ) : (
        <>
          {info.upcoming.length === 0 ? (
            <p className="text-[12px] text-neutral-500 dark:text-[#7c8787]">None</p>
          ) : (
            <ul className="text-[12px] text-neutral-800 dark:text-[#d4d8d8] space-y-0.5">
              {info.upcoming.map(t => <li key={t}>{fmtSessionTime(t, 'en')}</li>)}
            </ul>
          )}
          {notHeld.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-semibold mb-0.5">Not held:</p>
              <ul>
                {notHeld.map(w => <li key={w.start}>{fmtSessionTime(w.start, 'en')}: {SKIP_REASON[w.reason]}</li>)}
              </ul>
              <p className="mt-1">Press the button again to try the week after, or agree another time with the student.</p>
            </div>
          )}
          {open && info.toAdd > 0 && (
            info.upcoming.length === 0 ? (
              <p className="text-[11px] text-neutral-500 dark:text-[#7c8787]">
                {info.toAdd} week{info.toAdd === 1 ? '' : 's'} still to hold. Set the next session time above first.
              </p>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-neutral-500 dark:text-[#7c8787]">
                  {info.toAdd} week{info.toAdd === 1 ? '' : 's'} still to hold (4 − sessions done − weeks held), at the same day and time as the last one.
                  {invites ? ' The student gets a Calendar invite email for each new week.' : ' Invites go out when you confirm.'}
                </p>
                <button onClick={addWeeks} disabled={adding}
                  className="shrink-0 px-4 py-1.5 bg-green-100 border border-green-300 text-green-700 rounded-lg text-[12px] font-semibold disabled:opacity-40 dark:bg-green-400/12 dark:border-green-400/30 dark:text-green-400">
                  {adding ? 'Adding…' : 'Add remaining weeks'}
                </button>
              </div>
            )
          )}
        </>
      )}
    </div>
  )
}

// "Send review link" for a booking that's done (a pack: all its sessions):
// for bookings finished before reviews existed, and for students without an
// account (no dashboard to review from). Finishing a booking still emails the
// link by itself; this is for the ones that never got one.
function ReviewLinks({ booking, reviews, available, adminFetch, showToast, reload }: {
  booking: Booking
  reviews: ReviewRow[]
  available: boolean | null
  adminFetch: AdminFetch
  showToast: (msg: string, ms?: number) => void
  reload: () => Promise<void>
}) {
  const [busy, setBusy] = useState(0)
  const total = sessionsTotal(booking.service)
  const reviewable = reviewableSessions(booking.status, booking.sessions_used, total)
  if (available !== true || reviewable.length === 0) return null

  const label = total > 1 ? 'Whole pack' : 'Session'
  const statusOf = (n: number) => {
    const r = reviews.find(r => r.booking_id === booking.id && r.session_number === n)
    return r && isReviewStatus(r.status) ? r.status : null
  }

  async function send(n: number, again: boolean) {
    const who = booking.email || 'the student'
    const question = again
      ? `Email ${who} a new review link for the ${label.toLowerCase()}?\n\nThe link in the earlier email stops working.`
      : `Email ${who} a review link for the ${label.toLowerCase()}?`
    if (!confirm(question)) return
    setBusy(n)
    const { error } = await adminFetch(`/api/admin/bookings/${booking.id}/review`, 'POST', { session: n })
    setBusy(0)
    await reload()
    if (error) { showToast('Review link not sent: ' + error, 10000); return }
    showToast('Review link emailed to ' + who)
  }

  const labelCls = 'font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#7c8787]'
  const btnCls = 'shrink-0 px-3 py-1 border rounded-lg text-[11px] font-semibold disabled:opacity-40'

  return (
    <div className="pt-4 mb-5 border-t border-neutral-200 dark:border-[#1a1f1f] space-y-2">
      <span className={labelCls}>Review links</span>
      <ul className="space-y-1.5">
        {reviewable.map(n => {
          const action = reviewLinkAction(n, reviewable, statusOf(n))
          return (
            <li key={n} className="flex items-center justify-between gap-3 text-[12px] text-neutral-800 dark:text-[#d4d8d8]">
              <span>
                {label}
                <span className="ml-2 text-[11px] text-neutral-500 dark:text-[#7c8787]">
                  {action === 'reviewed' ? 'Reviewed' : action === 'resend' ? 'Asked, not written yet' : 'Not asked'}
                </span>
              </span>
              {action === 'send' && (
                <button onClick={() => send(n, false)} disabled={busy !== 0}
                  className={`${btnCls} bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-400/10 dark:border-amber-400/30 dark:text-amber-200`}>
                  {busy === n ? 'Sending…' : 'Send review link'}
                </button>
              )}
              {action === 'resend' && (
                <button onClick={() => send(n, true)} disabled={busy !== 0}
                  className={`${btnCls} border-neutral-300 text-neutral-600 dark:border-[#242b2b] dark:text-[#a3abab]`}>
                  {busy === n ? 'Sending…' : 'Email link again'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ─── Reviews ─────────────────────────────────────────────────────────────────

type ReviewFilter = 'pending' | 'approved' | 'hidden' | 'requested' | 'all'
const REVIEW_FILTERS: { key: ReviewFilter; label: string }[] = [
  { key: 'pending', label: 'To review' },
  { key: 'approved', label: 'On the site' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'requested', label: 'Asked, no reply' },
  { key: 'all', label: 'All' },
]

// Students' reviews: Approve puts one on the home and coaching pages, Hide takes it off.
function ReviewsPanel({ reviews, available, loadError, adminFetch, showToast, onChange, reload }: {
  reviews: ReviewRow[]
  available: boolean | null
  loadError: string
  adminFetch: AdminFetch
  showToast: (msg: string, ms?: number) => void
  onChange: (id: string, patch: Partial<ReviewRow>) => void
  reload: () => Promise<void>
}) {
  const [filter, setFilter] = useState<ReviewFilter>('pending')
  const [busy, setBusy] = useState('')

  async function setStatus(r: ReviewRow, status: 'approved' | 'hidden') {
    setBusy(r.id)
    const { data, error } = await adminFetch<{ status: ReviewRow['status']; approved_at: string | null }>(
      `/api/admin/reviews/${r.id}`, 'PATCH', { status })
    setBusy('')
    if (error || !data) { showToast('Update failed: ' + (error ?? 'no response'), 6000); return }
    onChange(r.id, data)
    showToast(status === 'approved' ? 'Approved: now on the home and coaching pages' : 'Hidden from the site')
  }

  async function resend(r: ReviewRow) {
    if (!confirm(`Email ${r.student_email ?? 'the student'} the review link again?\n\nThe link in the earlier email stops working.`)) return
    setBusy(r.id)
    const { error } = await adminFetch(`/api/admin/reviews/${r.id}`, 'POST')
    setBusy('')
    if (error) { showToast('Not sent: ' + error, 10000); return }
    showToast('Review link emailed again')
    reload()
  }

  if (loadError) return <p className="text-red-600 font-mono text-[11px] dark:text-red-400">{loadError}</p>
  if (available === null) return <p className="text-[12px] text-neutral-500 dark:text-[#7c8787]">Loading…</p>
  if (!available) return (
    <div className="rounded-[10px] border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      The session_reviews table doesn&apos;t exist yet. Run supabase/migrations/20261224000000_session_reviews.sql in the Supabase SQL Editor.
      Until then the site shows the testimonials written in lib/testimonials.ts, and no review emails go out.
    </div>
  )

  const shown = reviews.filter(r => filter === 'all' || r.status === filter)
  const count = (f: ReviewFilter) => f === 'all' ? reviews.length : reviews.filter(r => r.status === f).length
  const statusCls: Record<ReviewRow['status'], string> = {
    pending:   'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
    approved:  'bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30',
    hidden:    'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700',
    requested: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
  }
  const statusLabel: Record<ReviewRow['status'], string> = {
    pending: 'To review', approved: 'On the site', hidden: 'Hidden', requested: 'Asked',
  }
  const btn = 'px-3 py-1 rounded-lg text-[11px] font-semibold border disabled:opacity-40'

  return (
    <>
      <div className="flex flex-wrap gap-2 mb-4">
        {REVIEW_FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`px-3 py-1 rounded-full text-[11px] font-medium border transition ${filter === f.key ? 'border-green-500 text-green-700 bg-green-500/10 dark:text-green-400' : 'border-neutral-300 text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#7c8787] dark:hover:text-[#d4d8d8]'}`}>
            {f.label} <span className="font-mono text-[10px]">{count(f.key)}</span>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-neutral-500 dark:text-[#7c8787] mb-4">
        Finishing a booking emails the student a review link: a 1-hour session when it&apos;s marked done, a Mastery Pack once, after its last session.
        For bookings finished before reviews existed, open the booking and press Send review link.
        Approved reviews show on the home and coaching pages, newest first.
      </p>
      {shown.length === 0 ? (
        <p className="text-center py-10 text-neutral-500 font-mono text-[11px] dark:text-[#7c8787] bg-neutral-100 border border-neutral-200 rounded-[10px] dark:bg-[#0e1010] dark:border-[#1a1f1f]">No reviews here</p>
      ) : (
        <div className="space-y-3">
          {shown.map(r => {
            const packTotal = r.service ? sessionsTotal(r.service) : 1
            const session = r.session_number && packTotal > 1
              ? (r.session_number === packTotal ? ' · whole pack' : ` · session ${r.session_number}/${packTotal}`) : ''
            const when = r.status === 'requested' ? r.requested_at : (r.submitted_at ?? r.created_at)
            return (
              <div key={r.id} className="bg-neutral-100 border border-neutral-200 rounded-[10px] p-4 dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className={`font-mono text-[9px] uppercase tracking-widest px-2 py-0.5 rounded border ${statusCls[r.status]}`}>{statusLabel[r.status]}</span>
                  {r.rating !== null && (
                    <span className="text-amber-500 text-[13px] tracking-wider" aria-label={`${r.rating} of 5 stars`}>
                      {'★'.repeat(r.rating)}<span className="text-neutral-300 dark:text-neutral-700">{'★'.repeat(5 - r.rating)}</span>
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-neutral-500 dark:text-[#7c8787] ml-auto">
                    {r.status === 'requested' ? 'asked ' : ''}{when ? timeAgo(when) : ''}
                  </span>
                </div>
                {r.comment && <p className="text-[13px] text-neutral-800 dark:text-[#d4d8d8] whitespace-pre-line break-words">{r.comment}</p>}
                {r.comment_th && <p className="text-[12px] text-neutral-600 dark:text-[#9aa3a3] whitespace-pre-line break-words mt-2">{r.comment_th}</p>}
                <div className="mt-3 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                  <div className="text-[11px] text-neutral-500 dark:text-[#7c8787] min-w-0">
                    <p className="text-neutral-800 dark:text-[#d4d8d8] font-semibold">
                      {r.student_name ?? r.display_name ?? '—'}
                      {r.student_email && <span className="font-mono font-normal text-neutral-500 dark:text-[#7c8787]"> · {r.student_email}</span>}
                      {!r.booking_id && <span className="font-normal"> · imported testimonial</span>}
                    </p>
                    <p className="break-words">{r.service ?? '—'}{session}</p>
                    {r.status !== 'requested' && (
                      <p>Shown as: {r.show_name && r.display_name ? r.display_name : 'NTP Cuber student (name hidden)'}</p>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {r.status === 'requested' ? (
                      <button onClick={() => resend(r)} disabled={busy === r.id}
                        className={`${btn} border-neutral-300 text-neutral-700 dark:border-[#242b2b] dark:text-[#d4d8d8]`}>
                        {busy === r.id ? 'Sending…' : 'Email link again'}
                      </button>
                    ) : (
                      <>
                        {r.status !== 'approved' && (
                          <button onClick={() => setStatus(r, 'approved')} disabled={busy === r.id}
                            className={`${btn} bg-green-100 border-green-300 text-green-700 dark:bg-green-400/12 dark:border-green-400/30 dark:text-green-400`}>
                            Approve
                          </button>
                        )}
                        {r.status !== 'hidden' && (
                          <button onClick={() => setStatus(r, 'hidden')} disabled={busy === r.id}
                            className={`${btn} border-neutral-300 text-neutral-600 dark:border-[#242b2b] dark:text-[#7c8787]`}>
                            Hide
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
