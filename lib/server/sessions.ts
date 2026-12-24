// lib/server/sessions.ts
// Server-only helpers around the coaching_sessions table and free slots.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { COACHING_RULES, sessionMinutes, sessionWeeks } from '@/lib/coaching/availability'
import { PROMO_USE_BY, getPricingSnapshot, type ServiceCode } from '@/lib/coaching/pricing'
import { freeSlots, WEEK_MS, type Busy, type FreeSlotsInput, type SlotRules } from '@/lib/coaching/slots'
import { competitionDaysOff } from '@/lib/server/competitionDays'

/** The table doesn't exist yet (migration not applied). */
export function isMissingTable(err: { code?: string } | null | undefined): boolean {
  return err?.code === '42P01' || err?.code === 'PGRST205'
}

/** Postgres exclusion_violation: the time overlaps another scheduled session. */
export function isOverlap(err: { code?: string } | null | undefined): boolean {
  return err?.code === '23P01'
}

/**
 * Scheduled sessions that could clash with a new booking. `weeks` > 1 (Mastery
 * Pack) loads far enough ahead to cover the last week of a booking that starts
 * at the end of the booking horizon. `until` overrides that end; `excludeBookingId`
 * leaves out one booking's own sessions.
 */
export async function loadBusy(
  admin: SupabaseClient, now: Date,
  opts: { weeks?: number; until?: Date; excludeBookingId?: string } = {},
): Promise<{ busy: Busy[]; missingTable: boolean; error: string | null }> {
  const weeks = Math.max(1, opts.weeks ?? 1)
  const until = opts.until
    ?? new Date(now.getTime() + (COACHING_RULES.horizonDays + 2) * 86_400_000 + (weeks - 1) * WEEK_MS)
  let query = admin
    .from('coaching_sessions')
    .select('starts_at, ends_at')
    .eq('status', 'scheduled')
    .gt('ends_at', now.toISOString())
    .lt('starts_at', until.toISOString())
  if (opts.excludeBookingId) query = query.neq('booking_id', opts.excludeBookingId)
  const { data, error } = await query

  if (error) {
    if (isMissingTable(error)) return { busy: [], missingTable: true, error: null }
    return { busy: [], missingTable: false, error: error.message }
  }
  const busy = (data ?? []).map(r => ({ start: Date.parse(r.starts_at), end: Date.parse(r.ends_at) }))
  return { busy, missingTable: false, error: null }
}

/**
 * The booking rules with the coach's WCA competition days added to the time
 * off. Never throws: if the WCA can't be read, see lib/server/competitionDays.ts.
 */
export async function coachingRules(): Promise<SlotRules> {
  const competitionDays = await competitionDaysOff()
  if (competitionDays.length === 0) return COACHING_RULES
  return { ...COACHING_RULES, timeOff: [...COACHING_RULES.timeOff, ...competitionDays] }
}

/**
 * Everything freeSlots needs for one service, except the busy list.
 * `now` is the real time (lead time, horizon); `pricingNow` decides whether
 * the price is a promo one, whose session must be used by PROMO_USE_BY.
 * `rules` defaults to COACHING_RULES; pass coachingRules() to block
 * competition days.
 */
export function slotInput(
  code: ServiceCode, now: Date, pricingNow: Date, busy: Busy[], rules: SlotRules = COACHING_RULES,
): FreeSlotsInput | null {
  const durationMin = sessionMinutes(code)
  if (durationMin === null) return null
  const promo = getPricingSnapshot(pricingNow).compareAt[code] !== undefined
  const mustEndBy = promo ? Date.parse(code === 'pack_4' ? PROMO_USE_BY.pack : PROMO_USE_BY.single) : null
  return { now, durationMin, rules, busy, mustEndBy, weeks: sessionWeeks(code) }
}

export { freeSlots }
