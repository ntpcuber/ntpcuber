// app/api/slots/route.ts
// Free start times for a live service, e.g. GET /api/slots?service=live_60
// Returns only times, never who booked what.
import { NextResponse } from 'next/server'
import { getAdminClient, jsonError } from '@/lib/server/adminAuth'
import { previewAllowed, resolvePricingDate } from '@/lib/server/pricingDate'
import { coachingRules, freeSlots, loadBusy, slotInput } from '@/lib/server/sessions'
import { isServiceCode } from '@/lib/coaching/pricing'
import { debugLog } from '@/lib/server/competitionDays'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get('service')
  if (!isServiceCode(code)) return jsonError('Unknown service', 400)

  const now = new Date()
  const { now: pricingNow } = resolvePricingDate(url.searchParams.get('pricingDate'))

  const base = slotInput(code, now, pricingNow, [])
  if (!base) return jsonError('This service has no time slot', 400)

  // Competition days come from the WCA (cached), read while the sessions load.
  const [rules, { busy, missingTable, error }] = await Promise.all([
    coachingRules(),
    loadBusy(getAdminClient(), now, { weeks: base.weeks }),
  ])
  if (error) {
    console.error('Loading sessions failed:', error)
    return jsonError('load_failed', 500)
  }
  // Before the migration is applied, production must not offer times that could double-book.
  if (missingTable && !previewAllowed()) return jsonError('not_available', 503)

  const input = { ...base, rules, busy }
  const { days, slots } = freeSlots(input)
  return NextResponse.json(
    { durationMin: input.durationMin, weeks: input.weeks ?? 1, days, slots, setupMissing: missingTable || undefined, _debugTimeOff: rules.timeOff, _debugWca: debugLog },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
