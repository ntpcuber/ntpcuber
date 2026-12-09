'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase, getUser } from '@/lib/supabase'
import {
  BOOKING_STATUSES as STATUSES, MEET_LINK_RE, fromBangkokInput, isLiveService, isOnsiteService, mapsLink, sessionsTotal, toBangkokInput, usesMeet,
} from '@/lib/coaching/status'

interface Booking {
  id: string; name: string; email: string; service: string; wca_event?: string
  available_days?: string[]; booked_at: string; amount_thb?: number; status: string
  video_link?: string; preferred_time?: string; secondary_time?: string; goal?: string
  meet_link?: string | null; session_at?: string | null; sessions_used?: number
  // Onsite only
  duration_hours?: number | null; location_type?: 'home' | 'public' | null; place_name?: string | null
  location_address?: string | null; location_notes?: string | null
  location_lat?: number | null; location_lng?: number | null; travel_fee_thb?: number | null
}
type BookingPatch = Partial<Pick<Booking, 'status' | 'meet_link' | 'session_at' | 'sessions_used'>>
interface Purchase { id: string; user_id: string; course_slug: string; purchased_at: string; amount_thb?: number; email?: string; userName?: string }
interface UserRow { user_id: string; name: string; email: string; joined: string; bookings: number; courses: number }

type Tab = 'bookings' | 'users' | 'courses'

export default function AdminPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<Tab>('bookings')
  const [bookings, setBookings] = useState<Booking[]>([])
  const [users, setUsers] = useState<UserRow[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [bookingSearch, setBookingSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [detail, setDetail] = useState<Booking | null>(null)
  const [grantEmail, setGrantEmail] = useState('')
  const [grantSlug, setGrantSlug] = useState('')
  const [grantAmount, setGrantAmount] = useState('')
  const [grantError, setGrantError] = useState('')
  const [grantOpen, setGrantOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    getUser().then(async u => {
      if (!u) { router.replace('/login?next=/admin'); return }
      const isAdmin = (u.app_metadata as Record<string,unknown>)?.is_admin === true
      if (!isAdmin) { router.replace('/'); return }
      setReady(true)
      await Promise.all([loadBookings(), loadUsers(), loadPurchases()])
    })
  }, [])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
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
  async function updateBooking(id: string, patch: BookingPatch, okMsg: string): Promise<boolean> {
    const { data, error } = await adminFetch<BookingPatch>(`/api/admin/bookings/${id}`, 'PATCH', patch)
    if (error || !data) { showToast('Update failed: ' + (error ?? 'no response')); return false }
    setBookings(prev => prev.map(b => b.id === id ? { ...b, ...data } : b))
    setDetail(d => d?.id === id ? { ...d, ...data } : d)
    showToast(okMsg)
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

  const statTotal = bookings.length
  const statPending = bookings.filter(b => b.status === 'pending').length
  const statRevenue = bookings.reduce((s, b) => s + (b.amount_thb || 0), 0)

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
        {(['bookings','users','courses'] as Tab[]).map(t => (
          <button key={t} onClick={() => selectTab(t)}
            className={`flex items-center gap-2 px-5 py-2.5 text-[13px] font-medium border-l-2 transition-all ${tab === t ? 'text-green-600 border-green-500 bg-green-500/10 dark:text-green-400 dark:border-green-400 dark:bg-green-400/6' : 'text-neutral-500 border-transparent hover:text-neutral-900 dark:text-[#4a5252] dark:hover:text-[#d4d8d8]'}`}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
            <span className={`ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded ${tab === t ? 'bg-green-500/15 text-green-600 dark:bg-green-400/15 dark:text-green-400' : 'bg-neutral-200 text-neutral-500 dark:bg-[#242b2b] dark:text-[#4a5252]'}`}>
              {t === 'bookings' ? bookings.length : t === 'users' ? users.length : purchases.length}
            </span>
          </button>
        ))}
        <div className="mt-auto px-5 pt-4 border-t border-neutral-200 dark:border-[#1a1f1f]">
          <button onClick={() => supabase.auth.signOut().then(() => router.replace('/'))}
            className="w-full text-[11px] text-neutral-500 hover:text-neutral-900 border border-neutral-300 rounded-lg py-2 transition dark:text-[#4a5252] dark:hover:text-[#d4d8d8] dark:border-[#242b2b]">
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
          <span className="hidden sm:inline font-mono text-[10px] text-neutral-500 dark:text-[#4a5252] shrink-0">{new Date().toLocaleString('en-GB', { dateStyle:'medium', timeStyle:'short' })}</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-7">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-7">
            {[['Total Bookings', statTotal, 'all time', 'neutral'],['Pending', statPending, 'needs action', '#f59e0b'],['Users', users.length, 'registered', 'neutral'],['Revenue', statRevenue ? '฿'+statRevenue.toLocaleString() : '฿0', '฿ total', '#22c55e']].map(([label, val, sub, color]) => (
              <div key={label as string} className="bg-neutral-100 border border-neutral-200 rounded-[10px] p-4 sm:p-5 dark:bg-[#0e1010] dark:border-[#1a1f1f]">
                <p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-2 dark:text-[#4a5252]">{label}</p>
                <p className={`text-[20px] sm:text-[26px] font-bold leading-none ${color === 'neutral' ? 'text-neutral-900 dark:text-[#d4d8d8]' : ''}`} style={color === 'neutral' ? undefined : { color: color as string }}>{val}</p>
                <p className="text-[11px] text-neutral-500 mt-1 dark:text-[#4a5252]">{sub}</p>
              </div>
            ))}
          </div>

          {/* Bookings */}
          {tab === 'bookings' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <span className="font-mono text-[9px] uppercase tracking-widest text-[#4a5252]">All Coaching Bookings</span>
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
                          <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#4a5252]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBookings.length === 0 ? (
                        <tr><td colSpan={8} className="text-center py-10 text-neutral-500 font-mono text-[11px] dark:text-[#4a5252]">No bookings found</td></tr>
                      ) : filteredBookings.map(b => (
                        <tr key={b.id} className="border-b border-neutral-200 hover:bg-neutral-200/60 cursor-pointer dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]" onClick={() => setDetail(b)}>
                          <td className="px-4 py-3"><p className="font-semibold text-neutral-900 text-[13px] dark:text-white">{b.name}</p><p className="font-mono text-[11px] text-neutral-500 dark:text-[#4a5252]">{b.email}</p></td>
                          <td className="px-4 py-3 text-[13px] text-neutral-800 dark:text-[#d4d8d8]">
                            {b.service}
                            {isOnsiteService(b.service) && (
                              <p className="font-mono text-[10px] text-neutral-500 dark:text-[#4a5252] mt-0.5">
                                {b.duration_hours ? `${b.duration_hours} h · ` : ''}{b.location_type === 'public' ? (b.place_name || 'Public place') : 'Student’s place'}
                              </p>
                            )}
                            {(sessionsTotal(b.service) > 1 || b.meet_link) && (
                              <p className="font-mono text-[10px] text-neutral-500 dark:text-[#4a5252] mt-0.5">
                                {sessionsTotal(b.service) > 1 && `${b.sessions_used ?? 0}/${sessionsTotal(b.service)} sessions`}
                                {sessionsTotal(b.service) > 1 && b.meet_link && ' · '}
                                {b.meet_link && 'Meet link ✓'}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{b.wca_event || '—'}</td>
                          <td className="px-4 py-3 text-[11px] text-neutral-500 dark:text-[#4a5252]">{b.available_days?.join(', ') || '—'}</td>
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
                              className="px-2 py-1 border border-neutral-300 rounded-md text-[10px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#4a5252] dark:hover:text-[#d4d8d8]">Detail</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Users */}
          {tab === 'users' && (
            <div className="bg-neutral-100 border border-neutral-200 rounded-[10px] overflow-hidden dark:bg-[#0e1010] dark:border-[#1a1f1f]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-[#1a1f1f]">
                      {['Email','Name','Joined','Bookings','Courses',''].map(h => (
                        <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#4a5252]">{h}</th>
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
                            className="px-2 py-1 border border-neutral-300 rounded-md text-[10px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#4a5252] dark:hover:text-[#d4d8d8]">Grant Course</button>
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
                <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 dark:text-[#4a5252]">Course Purchases</span>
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
                          <th key={h} className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 px-4 py-3 text-left dark:text-[#4a5252]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {purchases.map(p => (
                        <tr key={p.id} className="border-b border-neutral-200 hover:bg-neutral-200/60 dark:border-[#1a1f1f] dark:hover:bg-white/[0.018]">
                          <td className="px-4 py-3"><p className="font-mono text-[11px] text-neutral-700 dark:text-[#d4d8d8]">{p.email}</p><p className="text-[11px] text-neutral-500 dark:text-[#4a5252]">{p.userName}</p></td>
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
        </div>
      </div>

      {/* Detail modal */}
      {detail && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-7 w-full max-w-lg max-h-[90vh] overflow-y-auto dark:bg-[#0e1010] dark:border-[#242b2b]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-5">
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-neutral-900 dark:text-white truncate">{detail.name}</p>
                <p className="font-mono text-[11px] text-neutral-500 dark:text-[#4a5252] truncate">{detail.email}</p>
              </div>
              <button onClick={() => setDetail(null)} className="shrink-0 ml-3 text-neutral-500 hover:text-neutral-900 dark:text-[#4a5252] dark:hover:text-[#d4d8d8] text-lg">✕</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12px] mb-5">
              {[['Service', detail.service],['WCA Event', detail.wca_event||'—'],['Days', detail.available_days?.join(', ')||'—'],['Pref. Time', detail.preferred_time||'—'],['Alt. Time', detail.secondary_time||'—'],['Amount', detail.amount_thb ? '฿'+detail.amount_thb : '—'],['Goal', detail.goal||'—'],['Booked', new Date(detail.booked_at).toLocaleString('en-GB')]].map(([k,v]) => (
                <div key={k} className="min-w-0"><p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#4a5252]">{k}</p><p className="text-neutral-800 dark:text-[#d4d8d8] break-words">{v}</p></div>
              ))}
              {isOnsiteService(detail.service) && ([
                ['Length', detail.duration_hours ? `${detail.duration_hours} h` : '—'],
                ['Travel fee', detail.travel_fee_thb != null ? '฿'+detail.travel_fee_thb : '—'],
                ['Where', detail.location_type === 'public' ? `Public: ${detail.place_name || '—'}` : 'Student’s place'],
              ] as [string, string][]).map(([k,v]) => (
                <div key={k} className="min-w-0"><p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#4a5252]">{k}</p><p className="text-neutral-800 dark:text-[#d4d8d8] break-words">{v}</p></div>
              ))}
              {isOnsiteService(detail.service) && (
                <div className="col-span-2 sm:col-span-3 min-w-0">
                  <p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#4a5252]">Address</p>
                  <p className="text-neutral-800 dark:text-[#d4d8d8] break-words">{detail.location_address || '—'}</p>
                  {detail.location_notes && <p className="text-neutral-500 dark:text-[#4a5252] break-words mt-1">Notes: {detail.location_notes}</p>}
                  {detail.location_lat != null && detail.location_lng != null && (
                    <a href={mapsLink(detail.location_lat, detail.location_lng)} target="_blank" rel="noopener noreferrer" className="text-green-600 dark:text-green-400">Open in Google Maps ↗</a>
                  )}
                </div>
              )}
              {detail.video_link && (
                <div><p className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 mb-0.5 dark:text-[#4a5252]">Video</p><a href={detail.video_link} target="_blank" className="text-green-600 dark:text-green-400">Open ↗</a></div>
              )}
            </div>
            <SessionEditor key={detail.id} booking={detail} onSave={updateBooking} />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-neutral-200 dark:border-[#1a1f1f]">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] uppercase text-neutral-500 dark:text-[#4a5252]">Status</span>
                <select value={detail.status} onChange={e => updateStatus(detail.id, e.target.value)}
                  className="bg-white border border-neutral-300 text-neutral-900 font-mono text-[10px] px-2 py-1 rounded-md dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]">
                  {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
                </select>
              </div>
              <button onClick={() => setDetail(null)} className="px-3 py-1.5 border border-neutral-300 rounded-lg text-[12px] text-neutral-500 hover:text-neutral-900 dark:border-[#242b2b] dark:text-[#4a5252] dark:hover:text-[#d4d8d8] w-full sm:w-auto">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Grant modal */}
      {grantOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setGrantOpen(false)}>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-7 w-full max-w-md max-h-[90vh] overflow-y-auto dark:bg-[#0e1010] dark:border-[#242b2b]" onClick={e => e.stopPropagation()}>
            <p className="text-[15px] font-bold text-neutral-900 dark:text-white mb-1">Grant Course Access</p>
            <p className="text-[12px] text-neutral-500 dark:text-[#4a5252] mb-5">Find user by email, then assign a course slug.</p>
            {([
              { label: 'User Email',            val: grantEmail,  setter: setGrantEmail,  placeholder: 'student@email.com', type: 'email'  },
              { label: 'Course Slug',            val: grantSlug,   setter: setGrantSlug,   placeholder: '3x3-beginner',      type: 'text'   },
              { label: 'Amount (฿) — optional', val: grantAmount, setter: setGrantAmount, placeholder: '200',               type: 'number' },
            ] as { label: string; val: string; setter: (v: string) => void; placeholder: string; type: string }[]).map(({ label, val, setter, placeholder, type }) => (
              <div key={label} className="mb-4">
                <label className="font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#4a5252]">{label}</label>
                <input type={type} value={val} onChange={e => setter(e.target.value)} placeholder={placeholder}
                  className="bg-white border border-neutral-300 text-neutral-900 px-3 py-2 rounded-lg text-[13px] outline-none focus:border-green-500 w-full dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]" />
              </div>
            ))}
            {grantError && <p className="text-red-600 font-mono text-[11px] mb-3 dark:text-red-400">{grantError}</p>}
            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button onClick={() => setGrantOpen(false)} className="px-3 py-1.5 border border-neutral-300 text-neutral-500 hover:text-neutral-900 rounded-lg text-[12px] dark:border-[#242b2b] dark:text-[#4a5252] dark:hover:text-[#d4d8d8]">Cancel</button>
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
// Meet link (online only), session time and the sessions counter, inside the booking detail modal.
// Keyed by booking id, so the drafts reset when another booking is opened.
function SessionEditor({ booking, onSave }: {
  booking: Booking
  onSave: (id: string, patch: BookingPatch, okMsg: string) => Promise<boolean>
}) {
  const [link, setLink] = useState(booking.meet_link ?? '')
  const [time, setTime] = useState(toBangkokInput(booking.session_at))
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const total = sessionsTotal(booking.service)
  const used = booking.sessions_used ?? 0
  const live = isLiveService(booking.service)
  const meet = usesMeet(booking.service)
  const dirty = link.trim() !== (booking.meet_link ?? '') || time !== toBangkokInput(booking.session_at)

  async function save() {
    setErr('')
    const trimmed = link.trim()
    if (trimmed && !MEET_LINK_RE.test(trimmed)) { setErr('Paste a Google Meet link, e.g. https://meet.google.com/abc-defg-hij'); return }
    setSaving(true)
    const ok = await onSave(booking.id, { meet_link: trimmed || null, session_at: fromBangkokInput(time) || null }, 'Session details saved')
    setSaving(false)
    if (ok) setLink(trimmed)
  }

  async function step(delta: number) {
    setSaving(true)
    await onSave(booking.id, { sessions_used: used + delta }, `Sessions → ${used + delta}/${total}`)
    setSaving(false)
  }

  const inputCls = 'bg-white border border-neutral-300 text-neutral-900 px-3 py-2 rounded-lg text-[13px] outline-none focus:border-green-500 w-full dark:bg-[#080909] dark:border-[#242b2b] dark:text-[#d4d8d8]'
  const labelCls = 'font-mono text-[9px] uppercase tracking-widest text-neutral-500 block mb-1.5 dark:text-[#4a5252]'
  const btnCls = 'w-8 h-8 border border-neutral-300 rounded-lg text-[14px] font-bold text-neutral-700 hover:text-neutral-900 disabled:opacity-40 dark:border-[#242b2b] dark:text-[#d4d8d8] dark:hover:text-white'

  return (
    <div className="pt-4 mb-5 border-t border-neutral-200 dark:border-[#1a1f1f] space-y-4">
      {live && (
        <>
          {meet && (
            <div>
              <label className={labelCls} htmlFor="meet-link">Google Meet link</label>
              <input id="meet-link" type="url" value={link} onChange={e => setLink(e.target.value)}
                placeholder="https://meet.google.com/abc-defg-hij" className={inputCls} />
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="session-at">Session date &amp; time (Bangkok)</label>
            <input id="session-at" type="datetime-local" value={time} onChange={e => setTime(e.target.value)} className={inputCls} />
          </div>
          {err && <p className="text-red-600 font-mono text-[11px] dark:text-red-400">{err}</p>}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-neutral-500 dark:text-[#4a5252]">Shown on the student&apos;s dashboard while the booking is confirmed or ongoing.</p>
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
          <p className="text-[11px] text-neutral-500 dark:text-[#4a5252] mt-1.5">Status follows the counter: some done → ongoing, all done → completed.</p>
        </div>
      )}
    </div>
  )
}
