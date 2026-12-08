// lib/server/sessions.ts
// Server-only helpers around the coaching_sessions table and free slots.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { COACHING_RULES, sessionMinutes } from '@/lib/coaching/availability'
import { PROMO_USE_BY, getPricingSnapshot, type ServiceCode } from '@/lib/coaching/pricing'
import { freeSlots, type Busy, type FreeSlotsInput } from '@/lib/coaching/slots'

/** The table doesn't exist yet (migration not applied). */
export function isMissingTable(err: { code?: string } | null | undefined): boolean {
  return err?.code === '42P01' || err?.code === 'PGRST205'
}

/** Postgres exclusion_violation: the time overlaps another scheduled session. */
export function isOverlap(err: { code?: string } | null | undefined): boolean {
  return err?.code === '23P01'
}

/** Scheduled sessions that could clash with a new booking. */
export async function loadBusy(
  admin: SupabaseClient, now: Date,
): Promise<{ busy: Busy[]; missingTable: boolean; error: string | null }> {
  const until = new Date(now.getTime() + (COACHING_RULES.horizonDays + 2) * 86_400_000)
  const { data, error } = await admin
    .from('coaching_sessions')
    .select('starts_at, ends_at')
    .eq('status', 'scheduled')
    .gt('ends_at', now.toISOString())
    .lt('starts_at', until.toISOString())

  if (error) {
    if (isMissingTable(error)) return { busy: [], missingTable: true, error: null }
    return { busy: [], missingTable: false, error: error.message }
  }
  const busy = (data ?? []).map(r => ({ start: Date.parse(r.starts_at), end: Date.parse(r.ends_at) }))
  return { busy, missingTable: false, error: null }
}

/**
 * Everything freeSlots needs for one service, except the busy list.
 * `now` is the real time (lead time, horizon); `pricingNow` decides whether
 * the price is a promo one, whose session must be used by PROMO_USE_BY.
 */
export function slotInput(code: ServiceCode, now: Date, pricingNow: Date, busy: Busy[]): FreeSlotsInput | null {
  const durationMin = sessionMinutes(code)
  if (durationMin === null) return null
  const promo = getPricingSnapshot(pricingNow).compareAt[code] !== undefined
  const mustEndBy = promo ? Date.parse(code === 'pack_4' ? PROMO_USE_BY.pack : PROMO_USE_BY.single) : null
  return { now, durationMin, rules: COACHING_RULES, busy, mustEndBy }
}

export { freeSlots }
