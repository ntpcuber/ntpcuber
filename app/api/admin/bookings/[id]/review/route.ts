// app/api/admin/bookings/[id]/review/route.ts
// Admin-only: POST { session: n } emails the student a review link for session n
// of this booking. For sessions marked done before reviews existed, and for
// students without an account (they have no dashboard to review from).
// A session already asked but not written gets a new link; one already
// reviewed, or not done yet, is refused.
import { NextResponse } from 'next/server'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'
import { sendReviewLinkForSession } from '@/lib/server/reviews'

// The email goes through Apps Script and can take a few seconds.
export const maxDuration = 30

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid booking id', 400)

  const body = await readJsonObject(req)
  const session = body?.session
  if (typeof session !== 'number' || !Number.isInteger(session) || session < 1 || session > 4) {
    return jsonError('session must be a session number from 1 to 4', 400)
  }

  const result = await sendReviewLinkForSession(admin, id, session, new URL(req.url).origin)
  if (!result.ok) return jsonError(result.error ?? 'Review link not sent', result.status ?? 500)
  return NextResponse.json({ sent: true })
}
