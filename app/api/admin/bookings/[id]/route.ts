// app/api/admin/bookings/[id]/route.ts
// Admin-only: update a coaching booking's status, Meet link, session time
// and sessions-used counter. Send any subset of those fields.
// When a save marks another session done (the counter goes up, or the status
// becomes Completed), the student is emailed a link to review that session.
import { NextResponse } from 'next/server'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'
import {
  BOOKING_STATUSES, MEET_LINK_RE, isBookingStatus, serviceCodeOf, sessionsTotal, type BookingStatus,
} from '@/lib/coaching/status'
import { sessionMinutes } from '@/lib/coaching/availability'
import { isMissingTable, isOverlap } from '@/lib/server/sessions'
import { syncCalendar } from '@/lib/server/calendarSync'
import { requestReview } from '@/lib/server/reviews'
import { sessionToRequest } from '@/lib/reviews/rules'
import type { SupabaseClient } from '@supabase/supabase-js'

const RETURN_COLUMNS = 'id, status, meet_link, session_at, sessions_used'

// Creating Calendar events goes through Apps Script and can take a few seconds per session.
export const maxDuration = 60

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid booking id', 400)

  const body = await readJsonObject(req)
  if (!body) return jsonError('Invalid request', 400)

  const update: {
    status?: BookingStatus; meet_link?: string | null; session_at?: string | null; sessions_used?: number
  } = {}

  // ── Status ────────────────────────────────────────────────────────────────
  if ('status' in body) {
    if (!isBookingStatus(body.status)) {
      return jsonError(`status must be one of: ${BOOKING_STATUSES.join(', ')}`, 400)
    }
    update.status = body.status
  }

  // ── Meet link ('' or null clears it) ──────────────────────────────────────
  if ('meet_link' in body) {
    const v = body.meet_link
    if (v === null || v === '') update.meet_link = null
    else if (typeof v === 'string' && v.trim().length <= 300 && MEET_LINK_RE.test(v.trim())) update.meet_link = v.trim()
    else return jsonError('Meet link must look like https://meet.google.com/abc-defg-hij', 400)
  }

  // ── Session time (ISO 8601; '' or null clears it) ─────────────────────────
  if ('session_at' in body) {
    const v = body.session_at
    if (v === null || v === '') update.session_at = null
    else if (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v))) update.session_at = new Date(v).toISOString()
    else return jsonError('Invalid session date/time', 400)
  }

  // ── Sessions used (needs the booking's service for the upper limit) ───────
  if ('sessions_used' in body) {
    const v = body.sessions_used
    if (typeof v !== 'number' || !Number.isInteger(v)) return jsonError('sessions_used must be a whole number', 400)

    const { data: current, error: readError } = await admin
      .from('coaching_bookings')
      .select('service, status')
      .eq('id', id)
      .maybeSingle()
    if (readError) return jsonError(readError.message, 500)
    if (!current) return jsonError('Booking not found', 404)

    const total = sessionsTotal(current.service)
    if (v < 0 || v > total) return jsonError(`sessions_used must be between 0 and ${total}`, 400)
    update.sessions_used = v

    // Keep the status in step with the counter unless the admin set one explicitly:
    // all sessions done → completed; some done → ongoing. Cancelled stays cancelled.
    if (!update.status && current.status !== 'cancelled') {
      if (v === total) update.status = 'completed'
      else if (v > 0) update.status = 'ongoing'
      else if (current.status === 'ongoing' || current.status === 'completed') update.status = 'confirmed'
    }
  }

  // { sync_calendar: true } on its own just retries the Calendar sync.
  const syncOnly = body.sync_calendar === true && Object.keys(update).length === 0
  if (syncOnly) {
    const calendar = await syncCalendar(admin, id)
    const { data: current, error: readError } = await admin
      .from('coaching_bookings').select(RETURN_COLUMNS).eq('id', id).maybeSingle()
    if (readError) return jsonError(readError.message, 500)
    if (!current) return jsonError('Booking not found', 404)
    return NextResponse.json({ ...current, calendar_error: calendar.ok ? undefined : calendar.error })
  }

  if (Object.keys(update).length === 0) return jsonError('Nothing to update', 400)

  // Before the save: to tell whether it marks a new session done (review email).
  const { data: before, error: beforeError } = await admin
    .from('coaching_bookings')
    .select('name, email, service, status, sessions_used')
    .eq('id', id)
    .maybeSingle()
  if (beforeError) return jsonError(beforeError.message, 500)
  if (!before) return jsonError('Booking not found', 404)

  // Keep the calendar (coaching_sessions) in step with the session time,
  // before saving the booking, so a clash leaves nothing half-changed.
  if ('session_at' in update && update.status !== 'cancelled') {
    const clash = await syncNextSession(admin, id, update.session_at ?? null)
    if (clash) return clash
  }

  const { data, error: dbError } = await admin
    .from('coaching_bookings')
    .update(update)
    .eq('id', id)
    .select(RETURN_COLUMNS)
    .maybeSingle()

  if (dbError) return jsonError(dbError.message, 500)
  if (!data) return jsonError('Booking not found', 404)

  // A cancelled booking frees its time slots.
  if (update.status === 'cancelled') {
    const { error: cancelError } = await admin
      .from('coaching_sessions')
      .update({ status: 'cancelled' })
      .eq('booking_id', id)
      .eq('status', 'scheduled')
    if (cancelError && !isMissingTable(cancelError)) console.error('Freeing slots failed for booking', id, cancelError)
  }

  // Review request: a failure never undoes the save; the admin page shows it,
  // and the Reviews tab can send the email again.
  let reviewError: string | undefined
  const total = sessionsTotal(before.service)
  const reviewSession = sessionToRequest(
    { status: before.status, used: before.sessions_used },
    { status: data.status, used: data.sessions_used },
    total,
  )
  if (reviewSession !== null) {
    const review = await requestReview(admin, { id, name: before.name, email: before.email, service: before.service },
      reviewSession, new URL(req.url).origin)
    if (!review.ok) {
      reviewError = review.error
      console.error('Review request failed for booking', id, review.error)
    }
  }

  // Calendar: create, move or delete events (and send the emails). A failure
  // never undoes the save; the admin page shows it and offers Retry.
  if ('status' in update || 'session_at' in update) {
    const calendar = await syncCalendar(admin, id)
    if (!calendar.ok) console.error('Calendar sync failed for booking', id, calendar.error)
    return NextResponse.json({
      ...data,
      meet_link: calendar.meetLink !== undefined ? calendar.meetLink : data.meet_link,
      calendar_error: calendar.ok ? undefined : calendar.error,
      review_error: reviewError,
    })
  }
  return NextResponse.json({ ...data, review_error: reviewError })
}

/**
 * Moves the booking's next scheduled session to `sessionAt` (or adds one),
 * or cancels it when `sessionAt` is null. Returns an error response on a clash.
 */
async function syncNextSession(admin: SupabaseClient, bookingId: string, sessionAt: string | null) {
  const { data: booking } = await admin
    .from('coaching_bookings').select('service').eq('id', bookingId).maybeSingle()
  if (!booking) return jsonError('Booking not found', 404)

  const code = serviceCodeOf(booking.service)
  const minutes = (code && sessionMinutes(code)) ?? (/30-Min/i.test(booking.service) ? 30 : 60)

  const { data: next, error: readError } = await admin
    .from('coaching_sessions')
    .select('id')
    .eq('booking_id', bookingId)
    .eq('status', 'scheduled')
    .gt('ends_at', new Date().toISOString())
    .order('starts_at')
    .limit(1)
    .maybeSingle()
  if (isMissingTable(readError)) return null          // migration not applied yet
  if (readError) return jsonError(readError.message, 500)

  let error
  if (!sessionAt) {
    if (!next) return null
    ;({ error } = await admin.from('coaching_sessions').update({ status: 'cancelled' }).eq('id', next.id))
  } else {
    const times = {
      starts_at: sessionAt,
      ends_at: new Date(Date.parse(sessionAt) + minutes * 60_000).toISOString(),
    }
    ;({ error } = next
      ? await admin.from('coaching_sessions').update(times).eq('id', next.id)
      : await admin.from('coaching_sessions').insert({ booking_id: bookingId, ...times }))
  }
  if (isOverlap(error)) return jsonError('That time overlaps another student\'s session', 409)
  if (error) return jsonError(error.message, 500)
  return null
}
