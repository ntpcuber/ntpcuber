// app/api/admin/bookings/[id]/weeks/route.ts
// Admin-only: "Add remaining weeks" for a Mastery Pack booked before the site
// held all four weeks. Holds the same weekday and time each following week for
// the sessions still to come, skipping weeks that clash, then syncs Google
// Calendar (a confirmed or ongoing pack gets an invite for each new week).
//
// Sessions still to hold = 4 − sessions used − upcoming sessions already held.
// GET shows the upcoming sessions and how many weeks are still to hold;
// POST holds them.
import { NextResponse } from 'next/server'
import { requireAdmin, jsonError, UUID_RE } from '@/lib/server/adminAuth'
import { serviceCodeOf, sessionsTotal } from '@/lib/coaching/status'
import { sessionMinutes } from '@/lib/coaching/availability'
import { promoUseBy } from '@/lib/coaching/pricing'
import { WEEK_MS, planExtraWeeks, type SkipReason } from '@/lib/coaching/slots'
import { coachingRules, isMissingTable, isOverlap, loadBusy } from '@/lib/server/sessions'
import { syncCalendar } from '@/lib/server/calendarSync'
import type { SupabaseClient } from '@supabase/supabase-js'

// Creating Calendar events goes through Apps Script and can take a few seconds per session.
export const maxDuration = 60

interface WeeksReply {
  /** Start times newly held, "2026-12-28T20:00:00+07:00". */
  added: string[]
  /** Weeks not held, and why. */
  skipped: { start: string; reason: SkipReason }[]
  /** Upcoming sessions of the booking after the change, in order. */
  upcoming: string[]
  calendar_error?: string
}

/** The pack, its upcoming held sessions and how many weeks are still to hold, or an error response. */
async function loadPack(admin: SupabaseClient, id: string, now: Date) {
  const { data: booking, error: bookingError } = await admin
    .from('coaching_bookings')
    .select('id, service, status, sessions_used, amount_thb, booked_at')
    .eq('id', id)
    .maybeSingle()
  if (bookingError) return { response: jsonError(bookingError.message, 500) }
  if (!booking) return { response: jsonError('Booking not found', 404) }

  const total = sessionsTotal(booking.service)
  if (total <= 1) return { response: jsonError('Only a Mastery Pack has more than one week', 400) }

  const { data: rows, error: sessionsError } = await admin
    .from('coaching_sessions')
    .select('starts_at')
    .eq('booking_id', id)
    .eq('status', 'scheduled')
    .gt('ends_at', now.toISOString())
    .order('starts_at')
  if (isMissingTable(sessionsError)) return { response: jsonError('The sessions table is not set up yet', 503) }
  if (sessionsError) return { response: jsonError(sessionsError.message, 500) }

  const held = (rows ?? []).map(r => Date.parse(r.starts_at))
  const open = booking.status !== 'cancelled' && booking.status !== 'completed'
  const toAdd = open ? Math.max(0, total - (booking.sessions_used ?? 0) - held.length) : 0
  return { booking, held, toAdd, open }
}

const iso = (ms: number) => new Date(ms).toISOString()

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error
  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid booking id', 400)

  const pack = await loadPack(admin, id, new Date())
  if ('response' in pack) return pack.response
  return NextResponse.json(
    { upcoming: pack.held.map(iso), toAdd: pack.toAdd },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid booking id', 400)

  const now = new Date()
  const pack = await loadPack(admin, id, now)
  if ('response' in pack) return pack.response
  const { booking, held, toAdd: count, open } = pack
  if (!open) return jsonError(`This booking is ${booking.status}`, 400)
  if (held.length === 0) {
    return jsonError('Set the next session time first, then add the remaining weeks', 400)
  }

  const code = serviceCodeOf(booking.service)
  const minutes = (code && sessionMinutes(code)) ?? 60
  const upcomingNow = held.map(iso)
  if (count <= 0) {
    return NextResponse.json({ added: [], skipped: [], upcoming: upcomingNow } satisfies WeeksReply)
  }

  // Other students' sessions around the new weeks (the buffer is checked too).
  const after = held[held.length - 1]
  // Time off includes the coach's WCA competition days.
  const [rules, { busy, error: busyError }] = await Promise.all([
    coachingRules(),
    loadBusy(admin, now, {
      until: new Date(after + (count + 1) * WEEK_MS),
      excludeBookingId: id,
    }),
  ])
  if (busyError) return jsonError(busyError, 500)

  const useBy = promoUseBy(booking.service, booking.amount_thb, booking.booked_at)
  const plan = planExtraWeeks({
    after, count, durationMin: minutes, rules, busy,
    mustEndBy: useBy ? Date.parse(useBy) : null,
  })

  // One insert per week, so a week that was taken a moment ago is skipped
  // without losing the others. The database refuses any overlap (23P01).
  const added: string[] = []
  const skipped = [...plan.skipped]
  for (const start of plan.hold) {
    const s = Date.parse(start)
    const { error: insertError } = await admin.from('coaching_sessions').insert({
      booking_id: id,
      starts_at:  new Date(s).toISOString(),
      ends_at:    new Date(s + minutes * 60_000).toISOString(),
    })
    if (isOverlap(insertError)) skipped.push({ start, reason: 'taken' })
    else if (insertError) {
      console.error('Adding a week failed for booking', id, insertError)
      return jsonError(`Saving ${start.slice(0, 10)} failed: ${insertError.message}` +
        (added.length ? ` (already held: ${added.map(a => a.slice(0, 10)).join(', ')})` : ''), 500)
    } else added.push(start)
  }
  skipped.sort((a, b) => a.start.localeCompare(b.start))

  const upcoming = [...upcomingNow, ...added.map(a => iso(Date.parse(a)))].sort()

  // Calendar: confirmed or ongoing packs get an event (and an email) per new week.
  let calendarError: string | undefined
  if (added.length > 0) {
    const calendar = await syncCalendar(admin, id)
    if (!calendar.ok) {
      console.error('Calendar sync failed for booking', id, calendar.error)
      calendarError = calendar.error
    }
  }

  return NextResponse.json({ added, skipped, upcoming, calendar_error: calendarError } satisfies WeeksReply)
}
