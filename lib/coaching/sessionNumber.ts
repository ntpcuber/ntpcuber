// lib/coaching/sessionNumber.ts
// Which session of a booking this is ("4" in "(4/4)"), for Calendar event
// titles and emails. Pure, no imports, so `npm test` can run it.

export interface NumberedSession {
  id: string
  starts_at: string
  ends_at: string
  status: string
}

/**
 * The session's number within its booking, from 1 to `total`.
 *
 * Counting saved session times alone is not enough: packs booked before the
 * site saved every session only have some of their times saved. So the number
 * is also worked out from the admin's "sessions done" counter: the first
 * upcoming session is number `used + 1`, the next `used + 2`, and so on. The
 * larger of the two counts wins (the counter can lag behind when a session
 * hasn't been ticked off yet), never more than `total`.
 */
export function sessionNumber(
  session: NumberedSession, all: NumberedSession[], used: number, total: number, now: number,
): number {
  const byStart = (a: NumberedSession, b: NumberedSession) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
  const counted = all.filter(s => s.status !== 'cancelled').sort(byStart)
  const upcoming = counted.filter(s => s.status === 'scheduled' && Date.parse(s.ends_at) > now)

  const byPosition = counted.findIndex(s => s.id === session.id) + 1
  const upcomingIndex = upcoming.findIndex(s => s.id === session.id)
  const byCounter = upcomingIndex >= 0 ? Math.max(0, used) + upcomingIndex + 1 : 0

  return Math.max(1, Math.min(total, Math.max(byPosition, byCounter)))
}
