// app/api/my-sessions/route.ts
// The signed-in student's next scheduled session for each of their bookings,
// e.g. { "next": { "<booking id>": "2027-01-04T13:00:00+00:00" } }.
// The dashboard needs this because coaching_bookings.session_at stays on a
// Mastery Pack's first session, and students can't read coaching_sessions
// themselves (that table has no RLS policies on purpose).
import { NextResponse } from 'next/server'
import { getAdminClient, jsonError } from '@/lib/server/adminAuth'
import { isMissingTable } from '@/lib/server/sessions'
import { nextSessionByBooking } from '@/lib/coaching/nextSession'

export async function GET(req: Request) {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return jsonError('Unauthorized', 401)

  const admin = getAdminClient()
  const { data: { user }, error: authError } = await admin.auth.getUser(token)
  if (authError || !user) return jsonError('Unauthorized', 401)

  const noStore = { headers: { 'Cache-Control': 'no-store' } }
  const { data: bookings, error: bookingsError } = await admin
    .from('coaching_bookings').select('id').eq('user_id', user.id)
  if (bookingsError) return jsonError('load_failed', 500)
  const ids = (bookings ?? []).map(b => b.id as string)
  if (ids.length === 0) return NextResponse.json({ next: {} }, noStore)

  const now = new Date()
  const { data: rows, error: sessionsError } = await admin
    .from('coaching_sessions')
    .select('booking_id, starts_at, ends_at')
    .in('booking_id', ids)
    .eq('status', 'scheduled')
    .gt('ends_at', now.toISOString())
  if (isMissingTable(sessionsError)) return NextResponse.json({ next: {} }, noStore)
  if (sessionsError) return jsonError('load_failed', 500)

  return NextResponse.json({ next: nextSessionByBooking(rows ?? [], now.getTime()) }, noStore)
}
