// lib/coaching/competitions.ts
// Turns the coach's WCA competitions into time off for the booking form.
//
// Pure functions with no runtime imports, so they run the same on the server
// and in the unit tests (`npm test`). The fetching and caching live in
// lib/server/competitionDays.ts.
import type { TimeRange } from './slots'

/** One competition the coach is registered for, as the WCA lists it. */
export interface Competition {
  id: string
  name: string
  /** "YYYY-MM-DD", the competition's own calendar date. */
  startDate: string
  /** "YYYY-MM-DD", same as startDate for a one-day competition. */
  endDate: string
  /** Two-letter country code, e.g. "TH"; null when the WCA gives none. */
  countryIso2: string | null
}

/** Extra days blocked around a competition outside Thailand (for travel). */
export interface TravelDays {
  before: number
  after: number
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

/** A real calendar date in "YYYY-MM-DD" form. */
function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false
  const t = Date.parse(`${v}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v
}

/**
 * Competitions from the WCA's /api/v0/users/<WCA ID> reply, with
 * upcoming_competitions and ongoing_competitions. That API isn't officially
 * documented, so anything that doesn't look right is left out, and a reply
 * with neither list is an error (the shape must have changed).
 */
export function parseUserCompetitions(json: unknown): Competition[] {
  if (!json || typeof json !== 'object') throw new Error('WCA reply is not an object')
  const body = json as Record<string, unknown>
  const lists = [body.upcoming_competitions, body.ongoing_competitions]
  if (!lists.some(Array.isArray)) throw new Error('WCA reply has no competition lists')

  const seen = new Set<string>()
  const out: Competition[] = []
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const c = item as Record<string, unknown>
      if (typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue
      if (c.cancelled_at) continue
      const startDate = c.start_date
      const endDate = isDate(c.end_date) ? c.end_date : startDate
      if (!isDate(startDate) || !isDate(endDate) || endDate < startDate) continue
      seen.add(c.id)
      out.push({
        id: c.id,
        name: typeof c.name === 'string' ? c.name : c.id,
        startDate,
        endDate,
        countryIso2: typeof c.country_iso2 === 'string' ? c.country_iso2.toUpperCase() : null,
      })
    }
  }
  return out
}

/**
 * The coach's registration status in a competition's public WCIF
 * (/api/v0/competitions/<id>/wcif/public): "accepted", "pending", …, or null
 * when the coach isn't listed. Throws when the reply isn't a WCIF.
 */
export function registrationStatus(wcif: unknown, wcaId: string): string | null {
  if (!wcif || typeof wcif !== 'object' || !Array.isArray((wcif as { persons?: unknown }).persons)) {
    throw new Error('WCIF reply has no persons list')
  }
  const want = wcaId.toUpperCase()
  for (const p of (wcif as { persons: unknown[] }).persons) {
    if (!p || typeof p !== 'object') continue
    const person = p as { wcaId?: unknown; registration?: unknown }
    if (typeof person.wcaId !== 'string' || person.wcaId.toUpperCase() !== want) continue
    const reg = person.registration as { status?: unknown } | null | undefined
    return reg && typeof reg.status === 'string' ? reg.status : null
  }
  return null
}

/**
 * Time off covering every day of each competition, midnight to midnight in
 * Bangkok, plus travel days before and after a competition outside Thailand.
 */
export function competitionTimeOff(comps: Competition[], travel: TravelDays = { before: 0, after: 0 }): TimeRange[] {
  return comps.map(c => {
    const abroad = c.countryIso2 !== null && c.countryIso2 !== 'TH'
    const before = abroad ? Math.max(0, Math.floor(travel.before)) : 0
    const after = abroad ? Math.max(0, Math.floor(travel.after)) : 0
    const start = Date.parse(`${c.startDate}T00:00:00+07:00`) - before * DAY_MS
    // End is the midnight after the last day.
    const end = Date.parse(`${c.endDate}T00:00:00+07:00`) + (1 + after) * DAY_MS
    return { start: bkkIso(start), end: bkkIso(end) }
  })
}

/** "2026-12-26T00:00:00+07:00" for an instant. */
function bkkIso(ms: number): string {
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 19) + '+07:00'
}
