// app/api/admin/bookings/[id]/route.ts
// Admin-only: update a coaching booking's status, Meet link, session time
// and sessions-used counter. Send any subset of those fields.
import { NextResponse } from 'next/server'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'
import {
  BOOKING_STATUSES, MEET_LINK_RE, isBookingStatus, sessionsTotal, type BookingStatus,
} from '@/lib/coaching/status'

const RETURN_COLUMNS = 'id, status, meet_link, session_at, sessions_used'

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

  if (Object.keys(update).length === 0) return jsonError('Nothing to update', 400)

  const { data, error: dbError } = await admin
    .from('coaching_bookings')
    .update(update)
    .eq('id', id)
    .select(RETURN_COLUMNS)
    .maybeSingle()

  if (dbError) return jsonError(dbError.message, 500)
  if (!data) return jsonError('Booking not found', 404)
  return NextResponse.json(data)
}
