// lib/coaching/availability.ts
// When live sessions can be booked. Edit this file to change your hours or
// add days off, then deploy. (A later phase moves this into the admin page.)
import type { SlotRules } from './slots'
import type { ServiceCode } from './pricing'
import type { TravelDays } from './competitions'

export const COACHING_RULES: SlotRules = {
  // Bangkok time. A session must fit completely inside a window.
  weekly: [
    { weekday: 1, start: '20:00', end: '23:00' },   // Monday
    { weekday: 5, start: '20:30', end: '23:00' },   // Friday
    { weekday: 6, start: '14:00', end: '23:00' },   // Saturday
    { weekday: 0, start: '16:00', end: '23:00' },   // Sunday
  ],

  // Days off and exams. Students can't book anything that overlaps.
  // WCA competitions you're accepted into are added automatically (see below).
  // Example: { start: '2026-12-31T00:00:00+07:00', end: '2027-01-02T00:00:00+07:00' },
  timeOff: [
    // New Year break: Wed 30 Dec 2026 to Fri 1 Jan 2027, all three days.
    { start: '2026-12-30T00:00:00+07:00', end: '2027-01-02T00:00:00+07:00' },
    // Sat 2 and Sun 3 Jan 2027, both whole days.
    { start: '2027-01-02T00:00:00+07:00', end: '2027-01-04T00:00:00+07:00' },
  ],

  stepMin: 30,       // offer a start time every 30 minutes
  bufferMin: 15,     // keep 15 minutes free before and after each session
  leadHours: 24,     // book at least 24 hours ahead
  horizonDays: 21,   // up to 3 weeks ahead
}

// Every day of each upcoming WCA competition this person is accepted into is
// blocked (Bangkok time, midnight to midnight). Pending registrations don't
// count. Set to null to stop reading competitions from the WCA.
export const COACH_WCA_ID: string | null = '2011MAHT02'

// Extra days to block before and after a competition outside Thailand, for
// travel. 0 = only the competition days themselves.
export const COMPETITION_TRAVEL_DAYS: TravelDays = { before: 0, after: 0 }

/** Length of a live session in minutes; null for critiques (no calendar slot). */
export function sessionMinutes(code: ServiceCode): number | null {
  switch (code) {
    case 'live_30': return 30
    case 'live_60':
    case 'live_60_return':
    case 'pack_4': return 60
    default: return null
  }
}

/** Weekly sessions held when this service is booked (Mastery Pack: 4 weeks in a row). */
export function sessionWeeks(code: ServiceCode): number {
  return code === 'pack_4' ? 4 : 1
}
