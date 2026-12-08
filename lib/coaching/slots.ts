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

export function freeSlots({ now, durationMin, rules, busy, mustEndBy }: FreeSlotsInput): FreeSlots {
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
        const e = s + dur
        if (s < earliest || s > latest) continue
        if (mustEndBy != null && e > mustEndBy) continue
        if (off.some(r => overlaps(s, e, r))) continue
        offeredToday = true
        if (busy.some(b => overlaps(s, e, { start: b.start - buffer, end: b.end + buffer }))) continue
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
