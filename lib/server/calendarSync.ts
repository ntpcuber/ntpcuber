// lib/server/calendarSync.ts
// Brings a booking's Google Calendar events in line with its sessions:
//   - confirmed/ongoing live booking, session without an event → create it
//     (Meet link, student invited, "session confirmed" emails)
//   - session moved since its event was made → move the event (emails)
//   - cancelled session that still has an event → delete it (emails)
// Safe to run again at any time: that is also how "Retry" works.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ACTIVE_STATUSES, fmtSessionRange, isBookingStatus, isLiveService, sessionsTotal } from '@/lib/coaching/status'
import { callAppsScript, calendarEnabled } from './appsScript'
import { sessionNumber } from '@/lib/coaching/sessionNumber'
import { eventForSession } from '@/lib/coaching/events'

interface SessionRow {
  id: string
  starts_at: string
  ends_at: string
  status: 'scheduled' | 'done' | 'cancelled'
  calendar_event_id: string | null
  calendar_starts_at: string | null
}

export interface CalendarResult {
  /** False when something could not be synced; the admin page offers Retry. */
  ok: boolean
  error?: string
  /** The booking's Meet link after syncing (may be newly created). */
  meetLink?: string | null
}

export async function syncCalendar(admin: SupabaseClient, bookingId: string): Promise<CalendarResult> {
  if (!calendarEnabled()) return { ok: true }

  const { data: booking, error: bookingError } = await admin
    .from('coaching_bookings')
    .select('id, name, email, service, wca_event, goal, status, meet_link, sessions_used')
    .eq('id', bookingId)
    .maybeSingle()
  if (bookingError) return { ok: false, error: bookingError.message }
  if (!booking || !isLiveService(booking.service)) return { ok: true }

  const { data, error: sessionsError } = await admin
    .from('coaching_sessions')
    .select('id, starts_at, ends_at, status, calendar_event_id, calendar_starts_at')
    .eq('booking_id', bookingId)
    .order('starts_at')
  if (sessionsError) return { ok: false, error: `Sessions: ${sessionsError.message}` }
  const sessions = (data ?? []) as SessionRow[]

  const errors: string[] = []
  let meetLink: string | null = booking.meet_link ?? null
  const total = sessionsTotal(booking.service)
  const used = booking.sessions_used ?? 0
  const syncNow = Date.now()

  const common = (s: SessionRow) => {
    const number = sessionNumber(s, sessions, used, total, syncNow)
    return {
      bookingId,
      sessionId: s.id,
      name: booking.name,
      email: booking.email,
      service: booking.service,
      // A pack with two events alternates: each session gets its own.
      wcaEvent: eventForSession(booking.wca_event, number),
      goal: booking.goal ?? '',
      start: new Date(s.starts_at).toISOString(),
      end: new Date(s.ends_at).toISOString(),
      whenEn: fmtSessionRange(s.starts_at, s.ends_at, 'en'),
      whenTh: fmtSessionRange(s.starts_at, s.ends_at, 'th'),
      sessionNumber: number,
      sessionsTotal: total,
      meetLink: meetLink ?? '',
    }
  }

  const setSession = (id: string, patch: Partial<SessionRow>) =>
    admin.from('coaching_sessions').update(patch).eq('id', id)

  // 1. Cancelled sessions: remove their events.
  for (const s of sessions) {
    if (s.status !== 'cancelled' || !s.calendar_event_id) continue
    const r = await callAppsScript('cancel', { ...common(s), eventId: s.calendar_event_id })
    if (!r.ok) { errors.push(`cancel: ${r.error}`); continue }
    await setSession(s.id, { calendar_event_id: null, calendar_starts_at: null })
  }

  // 2. Confirmed or ongoing: create or move the events of upcoming sessions.
  const active = isBookingStatus(booking.status) && ACTIVE_STATUSES.includes(booking.status)
  if (active) {
    const now = Date.now()
    for (const s of sessions) {
      if (s.status !== 'scheduled' || Date.parse(s.ends_at) <= now) continue

      if (!s.calendar_event_id) {
        // Mastery Pack: later sessions reuse the first event's Meet link.
        const reuse = sessions.find(o => o.id !== s.id && o.status !== 'cancelled' && o.calendar_event_id)
        const r = await callAppsScript('confirm', { ...common(s), reuseEventId: reuse?.calendar_event_id ?? '' })
        if (!r.ok || !r.eventId) { errors.push(`create: ${r.error ?? 'no event id'}`); continue }
        s.calendar_event_id = r.eventId
        await setSession(s.id, { calendar_event_id: r.eventId, calendar_starts_at: s.starts_at })
        // The event's own Meet is the one to use, even if another link was saved before.
        if (r.meetLink && r.meetLink !== meetLink) {
          meetLink = r.meetLink
          await admin.from('coaching_bookings').update({ meet_link: meetLink }).eq('id', bookingId)
        }
      } else if (!s.calendar_starts_at || Date.parse(s.calendar_starts_at) !== Date.parse(s.starts_at)) {
        const r = await callAppsScript('reschedule', { ...common(s), eventId: s.calendar_event_id })
        if (!r.ok) { errors.push(`move: ${r.error}`); continue }
        await setSession(s.id, { calendar_starts_at: s.starts_at })
      }
    }
  }

  return errors.length ? { ok: false, error: errors.join('; '), meetLink } : { ok: true, meetLink }
}
