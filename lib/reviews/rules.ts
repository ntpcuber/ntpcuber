// lib/reviews/rules.ts
// Session reviews: which sessions a student can review, how their name is
// shown, and what a valid review looks like. Shared by the review API, the
// admin booking route, the dashboard and the review form.
// Pure, with no imports, so `npm test` can run it.

export const REVIEW_STATUSES = ['requested', 'pending', 'approved', 'hidden'] as const
export type ReviewStatus = typeof REVIEW_STATUSES[number]

export function isReviewStatus(v: unknown): v is ReviewStatus {
  return typeof v === 'string' && (REVIEW_STATUSES as readonly string[]).includes(v)
}

export const REVIEW_COMMENT_MIN = 10
export const REVIEW_COMMENT_MAX = 1000

/**
 * How many of a booking's sessions are done, so can be reviewed.
 * A completed booking has all of them done; a pending one (payment not
 * checked yet) has none. Otherwise the admin's "sessions done" counter.
 */
export function sessionsDone(status: string, used: number | null | undefined, total: number): number {
  if (status === 'completed') return total
  if (status === 'pending') return 0
  return Math.max(0, Math.min(total, Math.floor(used ?? 0)))
}

/**
 * The sessions a student can review. A one-session booking: session 1, once
 * it's done. A multi-session pack (Mastery Pack) gets one review for the whole
 * pack, saved under its last session number, once every session is done.
 */
export function reviewableSessions(status: string, used: number | null | undefined, total: number): number[] {
  return sessionsDone(status, used, total) >= total ? [total] : []
}

/** Whether this session number is one the student can review now (see reviewableSessions). */
export function isReviewable(sessionNumber: number, status: string, used: number | null | undefined, total: number): boolean {
  return reviewableSessions(status, used, total).includes(sessionNumber)
}

/**
 * The session to ask a review for after an admin save, or null. One email
 * per booking: setting a 1-hour session to Completed asks about session 1;
 * a pack is asked once, when its last session is done (the counter reaches
 * 4, or the pack is set to Completed), never for the sessions before.
 */
export function sessionToRequest(
  before: { status: string; used: number | null | undefined },
  after: { status: string; used: number | null | undefined },
  total: number,
): number | null {
  if (after.status === 'cancelled') return null
  const was = reviewableSessions(before.status, before.used, total)
  const now = reviewableSessions(after.status, after.used, total)
  const fresh = now.filter(n => !was.includes(n))
  return fresh.length ? fresh[fresh.length - 1] : null
}

/**
 * The name shown with a published review: first name and the first letter of
 * the last name, e.g. "Pornpat Wongsawat" → "Pornpat W.". One word stays as it is.
 */
export function displayName(fullName: string | null | undefined): string {
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const first = words[0].slice(0, 40)
  if (words.length === 1) return first
  // Thai vowels เ แ โ ใ ไ are written before their consonant: use the consonant.
  const letters = [...words[words.length - 1]]
  const last = letters.find(ch => !/[\u0E40-\u0E44]/.test(ch)) ?? letters[0]
  return `${first} ${last.toUpperCase()}.`
}

export interface ReviewInput {
  rating: number
  comment: string
  showName: boolean
}

export type ReviewInputError = 'rating' | 'comment_short' | 'comment_long' | 'show_name'

/** Checks a submitted review. Returns the cleaned review, or what's wrong with it. */
export function parseReviewInput(body: Record<string, unknown>): { ok: true; review: ReviewInput } | { ok: false; error: ReviewInputError } {
  const rating = body.rating
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: 'rating' }

  const raw = typeof body.comment === 'string' ? body.comment : ''
  // Keep line breaks, drop other control characters, and trim each end.
  const comment = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim()
  const length = [...comment].length
  if (length < REVIEW_COMMENT_MIN) return { ok: false, error: 'comment_short' }
  if (length > REVIEW_COMMENT_MAX) return { ok: false, error: 'comment_long' }

  if (typeof body.showName !== 'boolean') return { ok: false, error: 'show_name' }
  return { ok: true, review: { rating, comment, showName: body.showName } }
}

/** A one-time review code from a link: base64url, 32 characters (24 random bytes). */
export function isReviewToken(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{32}$/.test(v)
}

/**
 * What admin's "Send review link" can do for one session of a booking:
 * - 'not_done': can't be reviewed yet (a pack is reviewed once, after its last session)
 * - 'send':     never asked, never reviewed: save a request and email the link
 * - 'resend':   asked but not written yet: email a new link (the old one stops working)
 * - 'reviewed': already written (waiting, on the site or hidden): nothing to send
 */
export type ReviewLinkAction = 'not_done' | 'send' | 'resend' | 'reviewed'

export function reviewLinkAction(
  sessionNumber: number, reviewable: number[], existing: ReviewStatus | null | undefined,
): ReviewLinkAction {
  if (!reviewable.includes(sessionNumber)) return 'not_done'
  if (!existing) return 'send'
  return existing === 'requested' ? 'resend' : 'reviewed'
}
