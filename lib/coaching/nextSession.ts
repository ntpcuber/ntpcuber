// lib/coaching/nextSession.ts
// The time a student's dashboard shows as "Next session". Pure, no imports,
// so `npm test` can run it.
//
// coaching_bookings.session_at is the first session a booking held, and it
// isn't moved on as sessions pass. A Mastery Pack holds four weekly sessions,
// so after the first one the dashboard has to read the next one from
// coaching_sessions instead (via /api/my-sessions).

export interface UpcomingRow {
  booking_id: string
  starts_at: string
  ends_at: string
}

/** Earliest upcoming session start per booking (sessions that already ended are left out). */
export function nextSessionByBooking(rows: UpcomingRow[], now: number): Record<string, string> {
  const next: Record<string, string> = {}
  for (const r of rows) {
    if (Date.parse(r.ends_at) <= now) continue
    const cur = next[r.booking_id]
    if (cur === undefined || Date.parse(r.starts_at) < Date.parse(cur)) next[r.booking_id] = r.starts_at
  }
  return next
}

/** How long after session_at a session is treated as over when no session row is known. */
const FALLBACK_LENGTH_MS = 60 * 60_000

/**
 * What to show as the next session time, or null for none.
 * `upcoming` is the result of /api/my-sessions (null when it couldn't be read).
 * Without a known upcoming session, session_at is shown only while that
 * session hasn't ended, so a past date is never called the next session.
 */
export function shownNextSession(
  bookingId: string, sessionAt: string | null | undefined,
  upcoming: Record<string, string> | null, now: number,
): string | null {
  const fromSessions = upcoming?.[bookingId]
  if (fromSessions) return fromSessions
  if (!sessionAt) return null
  const t = Date.parse(sessionAt)
  if (Number.isNaN(t) || t + FALLBACK_LENGTH_MS <= now) return null
  return sessionAt
}
