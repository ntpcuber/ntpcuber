// app/api/reviews/mine/route.ts
// The signed-in student's reviewed sessions, so the dashboard shows
// "Reviewed" in place of "Leave a review". Needs Authorization: Bearer <token>.
import { NextResponse } from 'next/server'
import { getAdminClient, jsonError } from '@/lib/server/adminAuth'
import { isReviewsMissing } from '@/lib/server/reviews'

export async function GET(req: Request) {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return jsonError('Unauthorized', 401)

  const admin = getAdminClient()
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return jsonError('Unauthorized', 401)

  const { data: bookings, error: bookingError } = await admin
    .from('coaching_bookings').select('id').eq('user_id', user.id)
  if (bookingError) return jsonError(bookingError.message, 500)
  const ids = (bookings ?? []).map(b => b.id as string)
  if (ids.length === 0) return NextResponse.json({ available: true, reviewed: [] })

  const { data, error, status } = await admin
    .from('session_reviews')
    .select('booking_id, session_number')
    .in('booking_id', ids)
    .neq('status', 'requested')
  // Before the migration has run, the dashboard shows no review buttons.
  if (isReviewsMissing(error, status)) return NextResponse.json({ available: false, reviewed: [] })
  if (error) return jsonError(error.message, 500)
  return NextResponse.json({
    available: true,
    reviewed: (data ?? []).map(r => `${r.booking_id}:${r.session_number}`),
  })
}
