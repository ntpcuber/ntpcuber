// app/api/reviews/route.ts
// A student's review of one session. Two ways in:
//   - the link in the review email: ?t=<one-time code> (no sign-in)
//   - the dashboard's "Leave a review": ?booking=<id>&session=<n> with the
//     student's Supabase access token (Authorization: Bearer …)
// GET says what is being reviewed; POST saves the review as pending, for the
// admin to approve. One review per session. Errors are short codes the
// review page turns into English or Thai.
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdminClient, readJsonObject, UUID_RE } from '@/lib/server/adminAuth'
import { hashReviewToken, isReviewsMissing } from '@/lib/server/reviews'
import { sessionsTotal } from '@/lib/coaching/status'
import { displayName, isReviewToken, parseReviewInput, sessionsDone } from '@/lib/reviews/rules'

type Target = {
  bookingId: string
  sessionNumber: number
  sessionsTotal: number
  service: string
  name: string
  /** The row asked for by email, if any. */
  rowId: string | null
  submitted: boolean
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status })
}

async function bearerUserId(admin: SupabaseClient, req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null
  const { data: { user } } = await admin.auth.getUser(token)
  return user?.id ?? null
}

/** Finds the session being reviewed, or the error response to send. */
async function findTarget(
  admin: SupabaseClient, req: Request,
  q: { token?: unknown; bookingId?: unknown; session?: unknown },
): Promise<{ target: Target; error?: never } | { target?: never; error: NextResponse }> {
  // ── By the link's one-time code ───────────────────────────────────────────
  if (q.token !== undefined && q.token !== null && q.token !== '') {
    if (!isReviewToken(q.token)) return { error: fail('link_invalid', 404) }
    const { data: row, error, status } = await admin
      .from('session_reviews')
      .select('id, status, session_number, booking:coaching_bookings(id, name, service)')
      .eq('token_hash', hashReviewToken(q.token))
      .maybeSingle()
    if (error) return { error: isReviewsMissing(error, status) ? fail('unavailable', 503) : fail('server', 500) }
    const booking = row && (Array.isArray(row.booking) ? row.booking[0] : row.booking) as
      { id: string; name: string; service: string } | null
    if (!row || !booking || !row.session_number) return { error: fail('link_invalid', 404) }
    return {
      target: {
        bookingId: booking.id, sessionNumber: row.session_number, sessionsTotal: sessionsTotal(booking.service),
        service: booking.service, name: booking.name, rowId: row.id, submitted: row.status !== 'requested',
      },
    }
  }

  // ── From the dashboard: the signed-in student's own booking ───────────────
  const bookingId = typeof q.bookingId === 'string' ? q.bookingId : ''
  const session = typeof q.session === 'number' ? q.session : Number(q.session)
  if (!UUID_RE.test(bookingId) || !Number.isInteger(session) || session < 1 || session > 4) {
    return { error: fail('not_found', 404) }
  }
  const userId = await bearerUserId(admin, req)
  if (!userId) return { error: fail('sign_in', 401) }

  const { data: booking, error: bookingError } = await admin
    .from('coaching_bookings')
    .select('id, user_id, name, service, status, sessions_used')
    .eq('id', bookingId)
    .maybeSingle()
  if (bookingError) return { error: fail('server', 500) }
  if (!booking || booking.user_id !== userId) return { error: fail('not_found', 404) }
  const total = sessionsTotal(booking.service)
  if (session > sessionsDone(booking.status, booking.sessions_used, total)) return { error: fail('not_done', 409) }

  const { data: row, error, status } = await admin
    .from('session_reviews')
    .select('id, status')
    .eq('booking_id', bookingId)
    .eq('session_number', session)
    .maybeSingle()
  if (error) return { error: isReviewsMissing(error, status) ? fail('unavailable', 503) : fail('server', 500) }
  return {
    target: {
      bookingId, sessionNumber: session, sessionsTotal: total, service: booking.service, name: booking.name,
      rowId: row?.id ?? null, submitted: !!row && row.status !== 'requested',
    },
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const admin = getAdminClient()
  const { target, error } = await findTarget(admin, req, {
    token: url.searchParams.get('t'),
    bookingId: url.searchParams.get('booking'),
    session: url.searchParams.get('session'),
  })
  if (error) return error
  return NextResponse.json({
    service: target.service,
    sessionNumber: target.sessionNumber,
    sessionsTotal: target.sessionsTotal,
    displayName: displayName(target.name),
    submitted: target.submitted,
  })
}

export async function POST(req: Request) {
  const body = await readJsonObject(req)
  if (!body) return fail('invalid', 400)

  const parsed = parseReviewInput(body)
  if (!parsed.ok) return fail(parsed.error, 400)
  const { rating, comment, showName } = parsed.review

  const admin = getAdminClient()
  const { target, error } = await findTarget(admin, req, {
    token: body.token, bookingId: body.bookingId, session: body.sessionNumber,
  })
  if (error) return error
  if (target.submitted) return fail('already_reviewed', 409)

  const review = {
    status: 'pending',
    rating,
    comment,
    show_name: showName,
    display_name: displayName(target.name),
    service: target.service,
    submitted_at: new Date().toISOString(),
    token_hash: null,          // the link works once
  }

  if (target.rowId) {
    // Only a row still waiting for its review: two tabs can't both save.
    const { data, error: saveError } = await admin
      .from('session_reviews')
      .update(review)
      .eq('id', target.rowId)
      .eq('status', 'requested')
      .select('id')
    if (saveError) return fail('server', 500)
    if (!data || data.length === 0) return fail('already_reviewed', 409)
  } else {
    const { error: saveError, status } = await admin
      .from('session_reviews')
      .insert({ ...review, booking_id: target.bookingId, session_number: target.sessionNumber })
    if (saveError?.code === '23505') return fail('already_reviewed', 409)
    if (saveError) return isReviewsMissing(saveError, status) ? fail('unavailable', 503) : fail('server', 500)
  }
  return NextResponse.json({ ok: true })
}
