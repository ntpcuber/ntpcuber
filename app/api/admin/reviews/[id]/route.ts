// app/api/admin/reviews/[id]/route.ts
// Admin-only.
//   PATCH { status: 'approved' | 'hidden' }  publish a review, or take it off the site
//   POST                                       email the review link again (new code)
import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'
import { REVIEWS_TAG, resendReviewRequest } from '@/lib/server/reviews'

// The email goes through Apps Script and can take a few seconds.
export const maxDuration = 30

const RETURN_COLUMNS = 'id, status, approved_at'

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid review id', 400)

  const body = await readJsonObject(req)
  const status = body?.status
  if (status !== 'approved' && status !== 'hidden') return jsonError('status must be approved or hidden', 400)

  const { data: current, error: readError } = await admin
    .from('session_reviews').select('status, approved_at').eq('id', id).maybeSingle()
  if (readError) return jsonError(readError.message, 500)
  if (!current) return jsonError('Review not found', 404)
  if (current.status === 'requested') return jsonError('This review hasn\u2019t been written yet', 409)

  // A review approved before keeps its place in the list when it's shown again.
  const patch = status === 'approved' && !current.approved_at
    ? { status, approved_at: new Date().toISOString() }
    : { status }
  const { data, error: dbError } = await admin
    .from('session_reviews')
    .update(patch)
    .eq('id', id)
    .neq('status', 'requested')
    .select(RETURN_COLUMNS)
    .maybeSingle()
  if (dbError) return jsonError(dbError.message, 500)
  if (!data) return jsonError('Review not found', 404)

  // The home and coaching pages show the change on their next visit.
  revalidateTag(REVIEWS_TAG, { expire: 0 })
  return NextResponse.json(data)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid review id', 400)

  const result = await resendReviewRequest(admin, id, new URL(req.url).origin)
  if (!result.ok) return jsonError(result.error ?? 'Sending failed', result.status ?? 502)
  return NextResponse.json({ ok: true })
}
