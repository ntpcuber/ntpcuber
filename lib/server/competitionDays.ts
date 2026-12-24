// lib/server/competitionDays.ts
// Server-only: the coach's accepted WCA competitions, as time off.
//
// Reads the WCA website's public API (no key, no sign-in). That API isn't
// officially documented, so the code is defensive:
//   - The list is kept for an hour, so the booking form doesn't wait on the
//     WCA every time.
//   - If the WCA can't be read, the last list that was read is kept, so
//     bookings don't stop, and the failure is logged. If nothing has been read
//     yet on this server (just after a deploy or a cold start), no competition
//     days are blocked until the WCA answers again.
//   - Each competition is checked in its public WCIF, and kept only when the
//     coach's registration there is "accepted". If that check can't be read,
//     the days are blocked anyway (the safer side).
import 'server-only'
import { COACH_WCA_ID, COMPETITION_TRAVEL_DAYS } from '@/lib/coaching/availability'
import {
  competitionTimeOff, parseUserCompetitions, registrationStatus, type Competition,
} from '@/lib/coaching/competitions'
import type { TimeRange } from '@/lib/coaching/slots'

const WCA_API = 'https://www.worldcubeassociation.org/api/v0'
const FRESH_MS = 60 * 60_000           // read the WCA again after an hour
const RETRY_MS = 5 * 60_000            // after a failure, try again in 5 minutes
const TIMEOUT_MS = 6_000

interface Saved { comps: Competition[]; at: number }

let saved: Saved | null = null          // last list read successfully
let lastFailureAt = 0
let inFlight: Promise<void> | null = null
// TEMP DEBUG (remove before merge)
export const debugLog: string[] = []

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

/** Competitions the coach is accepted into, from the WCA. Throws if the list can't be read. */
async function readFromWca(wcaId: string): Promise<Competition[]> {
  const id = encodeURIComponent(wcaId)
  const listed = parseUserCompetitions(
    await getJson(`${WCA_API}/users/${id}?upcoming_competitions=true&ongoing_competitions=true`),
  )
  const checked = await Promise.all(listed.map(async c => {
    try {
      const status = registrationStatus(
        await getJson(`${WCA_API}/competitions/${encodeURIComponent(c.id)}/wcif/public`), wcaId,
      )
      debugLog.push(`${c.id}:${status}`)
      if (status === 'accepted') return c
      console.warn(`WCA: ${c.id} left out, registration is ${status ?? 'not listed'}`)
      return null
    } catch (err) {
      debugLog.push(`${c.id}:check_failed`)
      console.error(`WCA: couldn't check the registration for ${c.id}, blocking its days anyway:`, err)
      return c
    }
  }))
  return checked.filter((c): c is Competition => c !== null)
}

async function refresh(wcaId: string): Promise<void> {
  try {
    saved = { comps: await readFromWca(wcaId), at: Date.now() }
  } catch (err) {
    lastFailureAt = Date.now()
    debugLog.push(`user_failed:${String(err)}`)
    console.error(
      saved
        ? 'WCA: reading competitions failed, keeping the list from ' + new Date(saved.at).toISOString() + ':'
        : 'WCA: reading competitions failed and no list was saved yet, so no competition days are blocked:',
      err,
    )
  }
}

/** Competitions whose days are blocked right now (cached; never throws). */
export async function coachCompetitions(): Promise<Competition[]> {
  if (!COACH_WCA_ID) return []
  const now = Date.now()
  const stale = !saved || now - saved.at >= FRESH_MS
  if (stale && now - lastFailureAt >= RETRY_MS) {
    inFlight ??= refresh(COACH_WCA_ID).finally(() => { inFlight = null })
    await inFlight
  }
  return saved?.comps ?? []
}

/** Time off for every day of the coach's accepted competitions. */
export async function competitionDaysOff(): Promise<TimeRange[]> {
  return competitionTimeOff(await coachCompetitions(), COMPETITION_TRAVEL_DAYS)
}
