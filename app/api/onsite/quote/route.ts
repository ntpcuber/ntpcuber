// app/api/onsite/quote/route.ts
// Final price for an onsite session at a location: hours × hourly rate plus the
// travel fee. Only the total goes back; the tiers and the base stay on the server.
import { NextResponse } from 'next/server'
import { jsonError, readJsonObject } from '@/lib/server/adminAuth'
import { resolvePricingDate } from '@/lib/server/pricingDate'
import { isLatLng, travelFee } from '@/lib/server/onsite'
import { isOnsiteHours, onsiteSessionFee, priceAt } from '@/lib/coaching/pricing'

export async function POST(req: Request) {
  const body = await readJsonObject(req)
  if (!body) return jsonError('Invalid request', 400)

  const at = { lat: body.lat, lng: body.lng }
  if (!isLatLng(at)) return jsonError('Location must be in Thailand', 400)
  if (!isOnsiteHours(body.hours)) return jsonError('Invalid session length', 400)

  const travel = travelFee(at)
  if (!travel.ok) {
    return NextResponse.json({ ok: false, reason: travel.reason }, { status: travel.reason === 'disabled' ? 503 : 200 })
  }

  const { now } = resolvePricingDate(body.pricingDate)
  const total = onsiteSessionFee(priceAt('onsite', now), body.hours) + travel.fee
  return NextResponse.json({ ok: true, total })
}
