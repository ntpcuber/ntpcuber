// lib/server/reviews.ts
// Server-only helpers around the session_reviews table: review requests
// (one-time link codes and the email), and the approved reviews the home and
// coaching pages show.
import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdminClient } from './adminAuth'
import { callAppsScript, calendarEnabled } from './appsScript'
import { isMissingTable } from './sessions'
import { sessionsTotal } from '@/lib/coaching/status'
import { displayName, isReviewStatus, reviewLinkAction, reviewableSessions } from '@/lib/reviews/rules'
import fallbackTestimonials, { type Testimonial } from '@/lib/testimonials'

/**
 * The session_reviews table doesn't exist yet (migration not run). PostgREST
 * says so in different ways: "table not found", "no relationship" for a query
 * that joins the booking, or a bare 404 for an insert.
 */
export function isReviewsMissing(err: { code?: string; message?: string } | null | undefined, status?: number): boolean {
  if (!err) return false
  if (isMissingTable(err)) return true
  if (err.code === 'PGRST200' && /session_reviews/.test(err.message ?? '')) return true
  return status === 404 && !err.code
}

/** Cache tag of the approved reviews; approving or hiding one expires it. */
export const REVIEWS_TAG = 'reviews'

/** A new one-time code for a review link (24 random bytes, base64url: 32 characters). */
export function newReviewToken(): string {
  return randomBytes(24).toString('base64url')
}

/** Only this hash is saved, so the table alone can't be used to post a review. */
export function hashReviewToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function reviewUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/review?t=${encodeURIComponent(token)}`
}

export interface ReviewRequestResult {
  /** True when an email went out, or when there was nothing to send. */
  ok: boolean
  /** Why the email did not go out, for the admin page. */
  error?: string
  /** HTTP status for the error: 404 no such review, 409 already written, 502 the email failed. */
  status?: number
  sent?: boolean
}

interface BookingForReview {
  id: string; name: string; email: string; service: string
}

/**
 * Asks the student to review one session: saves a "requested" row with a new
 * code and has the Apps Script email them the link. A session that already has
 * a row (asked before, or reviewed from the dashboard) gets no second email.
 * Never throws; a missing table (migration not run) just sends nothing.
 */
export async function requestReview(
  admin: SupabaseClient, booking: BookingForReview, sessionNumber: number, origin: string,
): Promise<ReviewRequestResult> {
  const token = newReviewToken()
  const { data, error, status } = await admin
    .from('session_reviews')
    .upsert({
      booking_id: booking.id,
      session_number: sessionNumber,
      token_hash: hashReviewToken(token),
      status: 'requested',
      service: booking.service,
      display_name: displayName(booking.name),
      requested_at: new Date().toISOString(),
    }, { onConflict: 'booking_id,session_number', ignoreDuplicates: true })
    .select('id')
  if (error) {
    if (isReviewsMissing(error, status)) return { ok: true, sent: false }
    return { ok: false, error: `Review request: ${error.message}` }
  }
  if (!data || data.length === 0) return { ok: true, sent: false }   // already asked or reviewed

  return sendReviewEmail(booking, sessionNumber, token, origin)
}

/** A new code for a review that was asked for but not written yet, and the email again. */
export async function resendReviewRequest(
  admin: SupabaseClient, reviewId: string, origin: string,
): Promise<ReviewRequestResult> {
  const { data: row, error } = await admin
    .from('session_reviews')
    .select('id, status, session_number, booking:coaching_bookings(id, name, email, service)')
    .eq('id', reviewId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message, status: 500 }
  if (!row) return { ok: false, error: 'Review not found', status: 404 }
  if (row.status !== 'requested') return { ok: false, error: 'This review has already been written', status: 409 }
  const booking = (Array.isArray(row.booking) ? row.booking[0] : row.booking) as BookingForReview | null
  if (!booking || !row.session_number) return { ok: false, error: 'This review has no booking to email', status: 409 }

  const token = newReviewToken()
  const { error: saveError } = await admin
    .from('session_reviews')
    .update({ token_hash: hashReviewToken(token), requested_at: new Date().toISOString() })
    .eq('id', reviewId)
    .eq('status', 'requested')
  if (saveError) return { ok: false, error: saveError.message, status: 500 }
  return sendReviewEmail(booking, row.session_number, token, origin)
}

/**
 * Admin's "Send review link" for one session of a booking, for sessions marked
 * done before reviews existed, or for a student who has no account (and so no
 * dashboard). Sends the first link, or a new one if the student was asked but
 * hasn't written it yet. Refuses a session that isn't done or is already reviewed.
 */
export async function sendReviewLinkForSession(
  admin: SupabaseClient, bookingId: string, sessionNumber: number, origin: string,
): Promise<ReviewRequestResult> {
  const { data: booking, error: bookingError } = await admin
    .from('coaching_bookings')
    .select('id, name, email, service, status, sessions_used')
    .eq('id', bookingId)
    .maybeSingle()
  if (bookingError) return { ok: false, error: bookingError.message, status: 500 }
  if (!booking) return { ok: false, error: 'Booking not found', status: 404 }
  if (!booking.email) return { ok: false, error: 'This booking has no email address', status: 409 }

  const { data: row, error: rowError, status: rowStatus } = await admin
    .from('session_reviews')
    .select('id, status')
    .eq('booking_id', bookingId)
    .eq('session_number', sessionNumber)
    .maybeSingle()
  if (rowError) {
    if (isReviewsMissing(rowError, rowStatus)) {
      return { ok: false, error: 'The session_reviews table doesn\u2019t exist yet: run the reviews SQL first', status: 503 }
    }
    return { ok: false, error: rowError.message, status: 500 }
  }

  const total = sessionsTotal(booking.service)
  const reviewable = reviewableSessions(booking.status, booking.sessions_used, total)
  const existing = row && isReviewStatus(row.status) ? row.status : null
  const action = reviewLinkAction(sessionNumber, reviewable, existing)
  if (action === 'not_done') {
    const why = total > 1 ? 'A pack is reviewed once, after all its sessions are done' : 'This session isn\u2019t marked done yet'
    return { ok: false, error: why, status: 409 }
  }
  if (action === 'reviewed') return { ok: false, error: 'This session has already been reviewed', status: 409 }
  if (action === 'resend' && row) {
    return resendReviewRequest(admin, row.id, origin)
  }

  const result = await requestReview(admin, booking as BookingForReview, sessionNumber, origin)
  // Another save asked for this session a moment ago: nothing new was saved or sent.
  if (result.ok && !result.sent) return { ok: false, error: 'This session was just asked for a review; refresh and try again', status: 409 }
  return result
}

async function sendReviewEmail(
  booking: BookingForReview, sessionNumber: number, token: string, origin: string,
): Promise<ReviewRequestResult> {
  if (!calendarEnabled()) {
    return { ok: false, error: 'Review emails need GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET in Vercel', status: 502 }
  }
  const r = await callAppsScript('review', {
    bookingId: booking.id,
    name: booking.name,
    email: booking.email,
    service: booking.service,
    sessionNumber,
    sessionsTotal: sessionsTotal(booking.service),
    reviewUrl: reviewUrl(origin, token),
  })
  if (!r.ok) {
    const hint = /unknown action/i.test(r.error ?? '') ? ' (paste the new Code.gs into Apps Script and deploy a new version)' : ''
    return { ok: false, error: `Review email not sent: ${r.error}${hint}`, status: 502 }
  }
  return { ok: true, sent: true }
}

// ─── Approved reviews for the home and coaching pages ────────────────────────

interface ApprovedRow {
  show_name: boolean; display_name: string | null; service: string | null
  rating: number; comment: string; comment_th: string | null
}

const loadApproved = unstable_cache(
  async (): Promise<Testimonial[]> => {
    const { data, error } = await getAdminClient()
      .from('session_reviews')
      .select('show_name, display_name, service, rating, comment, comment_th')
      .eq('status', 'approved')
      .order('approved_at', { ascending: false })
      .limit(50)
    // Thrown errors are not cached, so the next visit tries again.
    if (error) throw new Error(error.message)
    return (data as ApprovedRow[]).map(r => ({
      name: r.show_name ? (r.display_name ?? '') : '',
      anonymous: !r.show_name || !r.display_name,
      service: r.service ?? '',
      rating: r.rating,
      quoteEn: r.comment,
      quoteTh: r.comment_th ?? undefined,
    }))
  },
  ['approved-session-reviews'],
  { tags: [REVIEWS_TAG], revalidate: 300 },
)

/**
 * The reviews the site shows, newest approved first. Until the
 * session_reviews table exists (or if it can't be read), the testimonials
 * written in lib/testimonials.ts, so the pages never lose their reviews.
 */
export async function publishedTestimonials(): Promise<Testimonial[]> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fallbackTestimonials
  try {
    return await loadApproved()
  } catch (err) {
    console.warn('Approved reviews could not be read, showing the built-in testimonials:', err instanceof Error ? err.message : err)
    return fallbackTestimonials
  }
}
