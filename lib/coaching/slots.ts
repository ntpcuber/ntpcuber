// lib/coaching/slots.ts
// Works out which live-session start times are free.
//
// Pure functions with no imports, so they run the same in the API routes and
// in the unit tests (`npm test`). Every time is Bangkok time (UTC+7, no
// daylight saving), and slots are returned as "2026-12-20T14:00:00+07:00".

export interface WeeklyWindow {
  /** 0 = Sunday … 6 = Saturday, as in Date.getDay(). */
  weekday: number
  /** "HH:MM", Bangkok time. */
  start: string
  /** "HH:MM", Bangkok time, after start, at most "24:00". */
  end: string
}

export interface TimeRange {
  /** ISO 8601 with an offset, e.g. "2026-12-31T00:00:00+07:00". */
  start: string
  end: string
}

export interface SlotRules {
  weekly: WeeklyWindow[]
  timeOff: TimeRange[]
  /** Start times are offered every stepMin minutes from the window start. */
  stepMin: number
  /** Free time kept before and after every booked session. */
  bufferMin: number
  /** No booking starts sooner than this after now. */
  leadHours: number
  /** No booking starts later than this many days after now. */
  horizonDays: number
}

/** A session already in the calendar, in epoch milliseconds. */
export interface Busy { start: number; end: number }

export interface FreeSlotsInput {
  now: Date
  durationMin: number
  rules: SlotRules
  busy: Busy[]
  /** Optional: the session must end by this moment (promo use-by date). */
  mustEndBy?: number | null
  /**
   * Optional: how many weekly sessions one booking holds (Mastery Pack = 4).
   * A start time is free only when the same time is free every week. Lead time
   * and horizon apply to the first session only; time off, the buffer and
   * mustEndBy apply to every week.
   */
  weeks?: number
}

export interface FreeSlots {
  /** Coaching days in range (Bangkok "YYYY-MM-DD"), including ones already full. */
  days: string[]
  /** Free start times, sorted. */
  slots: string[]
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const BKK = 7 * HOUR
/** Bangkok has no daylight saving, so "same time next week" is always 7 × 24 h. */
export const WEEK_MS = 7 * DAY

/** "YYYY-MM-DD" of an instant, in Bangkok. */
export function bangkokDate(ms: number): string {
  return new Date(ms + BKK).toISOString().slice(0, 10)
}

/** Epoch ms of a Bangkok wall-clock time ("24:00" means the next midnight). */
function bangkokMs(date: string, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return Date.parse(`${date}T00:00:00+07:00`) + h * HOUR + m * MIN
}

/** "2026-12-20T14:00:00+07:00" for an instant. */
export function toSlotIso(ms: number): string {
  return new Date(ms + BKK).toISOString().slice(0, 16) + ':00+07:00'
}

/** Start times of every weekly session of a booking, first one included. */
export function weeklyStarts(firstStart: number, weeks = 1): number[] {
  return Array.from({ length: Math.max(1, weeks) }, (_, k) => firstStart + k * WEEK_MS)
}

export function freeSlots({ now, durationMin, rules, busy, mustEndBy, weeks = 1 }: FreeSlotsInput): FreeSlots {
  const nowMs = now.getTime()
  const earliest = nowMs + rules.leadHours * HOUR
  const latest = nowMs + rules.horizonDays * DAY
  const dur = durationMin * MIN
  const buffer = rules.bufferMin * MIN
  const step = rules.stepMin * MIN

  const off = rules.timeOff.map(r => ({ start: Date.parse(r.start), end: Date.parse(r.end) }))
  const overlaps = (s: number, e: number, r: Busy) => s < r.end && e > r.start

  const days: string[] = []
  const slots: string[] = []

  // One extra day either side covers windows that cross the range edges.
  for (let d = 0; d <= rules.horizonDays + 1; d++) {
    const date = bangkokDate(nowMs + d * DAY)
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
    let offeredToday = false

    for (const w of rules.weekly) {
      if (w.weekday !== weekday) continue
      const winEnd = bangkokMs(date, w.end)
      for (let s = bangkokMs(date, w.start); s + dur <= winEnd; s += step) {
        if (s < earliest || s > latest) continue
        const sessions = weeklyStarts(s, weeks).map(ws => ({ start: ws, end: ws + dur }))
        // Use-by date and time off: the time is not offered at all.
        if (mustEndBy != null && sessions.some(x => x.end > mustEndBy)) continue
        if (sessions.some(x => off.some(r => overlaps(x.start, x.end, r)))) continue
        offeredToday = true
        // Booked by someone else (with the buffer) in any week: shown as full.
        if (sessions.some(x => busy.some(b => overlaps(x.start, x.end, { start: b.start - buffer, end: b.end + buffer })))) continue
        slots.push(toSlotIso(s))
      }
    }
    if (offeredToday) days.push(date)
  }

  slots.sort()
  return { days, slots }
}

/** True when `slot` (any ISO form) is one of the free start times. */
export function isFreeSlot(slot: string, input: FreeSlotsInput): boolean {
  const t = Date.parse(slot)
  if (Number.isNaN(t)) return false
  return freeSlots(input).slots.some(s => Date.parse(s) === t)
}

export type SkipReason = 'taken' | 'time_off' | 'past_use_by'

export interface ExtraWeeksInput {
  /** Start of the booking's last held session; new weeks follow it. */
  after: number
  /** How many more weekly sessions to hold. */
  count: number
  durationMin: number
  rules: Pick<SlotRules, 'timeOff' | 'bufferMin'>
  /** Other bookings' scheduled sessions. */
  busy: Busy[]
  mustEndBy?: number | null
}

export interface ExtraWeeksPlan {
  /** Start times that look free, as "2026-12-20T14:00:00+07:00". */
  hold: string[]
  /** Weeks that can't be held at that time, and why. */
  skipped: { start: string; reason: SkipReason }[]
}

/**
 * For a Mastery Pack booked before all its weeks were held: the same weekday
 * and time on the `count` weeks after `after`. Weekly opening hours are not
 * checked (admin may have set a time outside them on purpose), but time off,
 * the promo use-by date and other students' sessions with the buffer are.
 */
export function planExtraWeeks({ after, count, durationMin, rules, busy, mustEndBy }: ExtraWeeksInput): ExtraWeeksPlan {
  const dur = durationMin * MIN
  const buffer = rules.bufferMin * MIN
  const off = rules.timeOff.map(r => ({ start: Date.parse(r.start), end: Date.parse(r.end) }))
  const overlaps = (s: number, e: number, r: Busy) => s < r.end && e > r.start

  const plan: ExtraWeeksPlan = { hold: [], skipped: [] }
  for (let k = 1; k <= count; k++) {
    const s = after + k * WEEK_MS
    const e = s + dur
    const start = toSlotIso(s)
    if (mustEndBy != null && e > mustEndBy) plan.skipped.push({ start, reason: 'past_use_by' })
    else if (off.some(r => overlaps(s, e, r))) plan.skipped.push({ start, reason: 'time_off' })
    else if (busy.some(b => overlaps(s, e, { start: b.start - buffer, end: b.end + buffer }))) plan.skipped.push({ start, reason: 'taken' })
    else plan.hold.push(start)
  }
  return plan
}
