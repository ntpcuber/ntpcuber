// app/api/admin/reviews/route.ts
// Admin-only: every session review, newest first, with the booking's name and
// email. The table is server-only (no RLS policies), so the admin page reads it here.
import { NextResponse } from 'next/server'
import { requireAdmin, jsonError } from '@/lib/server/adminAuth'
import { isReviewsMissing } from '@/lib/server/reviews'

export async function GET(req: Request) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { data, error: dbError, status } = await admin
    .from('session_reviews')
    .select('id, booking_id, session_number, status, rating, comment, comment_th, show_name, display_name, service, requested_at, submitted_at, approved_at, created_at, booking:coaching_bookings(name, email)')
    .order('created_at', { ascending: false })
    .limit(500)
  if (isReviewsMissing(dbError, status)) return NextResponse.json({ available: false, reviews: [] })
  if (dbError) return jsonError(dbError.message, 500)

  const reviews = (data ?? []).map(({ booking, ...r }) => {
    const b = (Array.isArray(booking) ? booking[0] : booking) as { name?: string; email?: string } | null
    return { ...r, student_name: b?.name ?? null, student_email: b?.email ?? null }
  })
  return NextResponse.json({ available: true, reviews })
}
