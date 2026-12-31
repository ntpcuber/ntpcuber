// app/api/bookings/route.ts
// Creates a coaching booking. The price is decided here, never by the browser:
// the client sends the amount it showed (and the student paid), and it must
// match today's price, or the previous price within the grace window.
import { NextResponse } from 'next/server'
import { getAdminClient, jsonError, readJsonObject } from '@/lib/server/adminAuth'
import { resolvePricingDate } from '@/lib/server/pricingDate'
import { PAID_STATUSES, mapsLink } from '@/lib/coaching/status'
import { isLatLng, travelFee } from '@/lib/server/onsite'
import {
  SERVICE_NAME_EN, acceptedAmounts, isCritique, isOnsite, isOnsiteDay, isOnsiteHours, isServiceCode, onsiteSessionFee, priceAt, type OnsiteHours,
} from '@/lib/coaching/pricing'

const WCA_EVENTS = ['3x3','2x2','4x4','5x5','6x6','7x7','OH (One-Handed)','Skewb','Pyraminx','Square-1','Megaminx']
const DAYS = ['Mon', 'Fri', 'Sat', 'Sun']
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_RECEIPT_BASE64 = 3_000_000 // ~2.2 MB of image data
const LOCATION_TYPES = ['home', 'public'] as const

function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s && s.length <= max ? s : null
}

function optStr(v: unknown, max: number): string | null | undefined {
  if (v === undefined || v === null || v === '') return null
  return str(v, max) ?? undefined   // undefined = present but invalid
}

/** A returning client has a confirmed, ongoing or completed 1-hour booking (English or Thai name). */
async function isReturningClient(admin: ReturnType<typeof getAdminClient>, userId: string) {
  const { data, error } = await admin
    .from('coaching_bookings')
    .select('id')
    .eq('user_id', userId)
    .in('status', [...PAID_STATUSES])
    .or('service.ilike.%1 Hour%,service.ilike.%1 ชั่วโมง%')
    .limit(1)
  return !error && (data?.length ?? 0) > 0
}

export async function POST(req: Request) {
  const body = await readJsonObject(req)
  if (!body) return jsonError('Invalid request', 400)

  // ── Service and price ──────────────────────────────────────────────────────
  const code = body.serviceCode
  if (!isServiceCode(code)) return jsonError('Unknown service', 400)
  const expectedAmount = body.expectedAmount
  if (typeof expectedAmount !== 'number' || !Number.isInteger(expectedAmount)) {
    return jsonError('Invalid amount', 400)
  }
  const { now } = resolvePricingDate(body.pricingDate)

  // ── Contact details ────────────────────────────────────────────────────────
  const name = str(body.name, 120)
  const email = str(body.email, 200)
  if (!name) return jsonError('Name is required', 400)
  if (!email || !EMAIL_RE.test(email)) return jsonError('A valid email is required', 400)

  // ── Service-specific fields ────────────────────────────────────────────────
  const critique = isCritique(code)
  let videoLink: string | null = null
  let wcaEvent: string | null = null
  let availableDays: string[] | null = null
  let preferredTime: string | null = null
  let secondaryTime: string | null = null
  let goal: string | null = null

  if (critique) {
    videoLink = str(body.videoLink, 500)
    if (!videoLink || !/^https?:\/\//i.test(videoLink)) return jsonError('A video link is required', 400)
  } else {
    wcaEvent = str(body.wcaEvent, 50)
    if (!wcaEvent || !WCA_EVENTS.includes(wcaEvent)) return jsonError('Please choose a WCA event', 400)

    const days = body.availableDays
    if (!Array.isArray(days) || days.length === 0 || !days.every(d => typeof d === 'string' && DAYS.includes(d))) {
      return jsonError('Please choose at least one day', 400)
    }
    availableDays = [...new Set(days as string[])]
    // Onsite sessions are on weekends only.
    if (isOnsite(code) && !availableDays.every(isOnsiteDay)) {
      return jsonError('Onsite sessions are on Saturdays and Sundays only', 400)
    }

    preferredTime = str(body.preferredTime, 5)
    secondaryTime = str(body.secondaryTime, 5)
    if (!preferredTime || !TIME_RE.test(preferredTime) || !secondaryTime || !TIME_RE.test(secondaryTime)) {
      return jsonError('Please choose your preferred times', 400)
    }

    const g = optStr(body.goal, 1000)
    if (g === undefined) return jsonError('Goal is too long', 400)
    goal = g
  }

  // ── Onsite: where, how long, and the travel fee (worked out here) ─────────
  const onsite = isOnsite(code)
  let onsiteDetails: {
    duration_hours: OnsiteHours; location_type: string; place_name: string | null
    location_address: string; location_notes: string | null
    location_lat: number; location_lng: number; travel_fee_thb: number
  } | null = null
  let travel = 0

  if (onsite) {
    const hours = body.durationHours
    if (!isOnsiteHours(hours)) return jsonError('Please choose a session length', 400)

    const locationType = body.locationType
    if (typeof locationType !== 'string' || !(LOCATION_TYPES as readonly string[]).includes(locationType)) {
      return jsonError('Please choose where the session will be', 400)
    }
    const placeName = optStr(body.placeName, 200)
    if (placeName === undefined) return jsonError('Place name is too long', 400)
    if (locationType === 'public' && !placeName) return jsonError('Please name the mall or building', 400)

    const address = str(body.locationAddress, 300)
    const at = { lat: body.locationLat, lng: body.locationLng }
    if (!address || !isLatLng(at)) return jsonError('Please choose your location', 400)
    const notes = optStr(body.locationNotes, 500)
    if (notes === undefined) return jsonError('Location notes are too long', 400)

    const fee = travelFee(at)
    if (!fee.ok) {
      return NextResponse.json({ error: fee.reason === 'disabled' ? 'onsite_unavailable' : 'out_of_range' }, { status: 400 })
    }
    travel = fee.fee
    onsiteDetails = {
      duration_hours:   hours,
      location_type:    locationType,
      place_name:       locationType === 'public' ? placeName : null,
      location_address: address,
      location_notes:   notes,
      location_lat:     at.lat,
      location_lng:     at.lng,
      travel_fee_thb:   travel,
    }
  }

  // ── Receipt (forwarded to Apps Script, not stored in the database yet) ────
  const receiptData = typeof body.receiptData === 'string' ? body.receiptData : ''
  if (!receiptData) return jsonError('Please upload your payment receipt', 400)
  if (receiptData.length > MAX_RECEIPT_BASE64) return jsonError('Receipt file is too large', 413)
  const receiptName = str(body.receiptName, 200) ?? 'receipt.jpg'

  const admin = getAdminClient()

  // ── Who is booking (optional) ──────────────────────────────────────────────
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  let userId: string | null = null
  if (token) {
    const { data: { user } } = await admin.auth.getUser(token)
    userId = user?.id ?? null
  }

  if (code === 'live_60_return') {
    if (!userId || !(await isReturningClient(admin, userId))) {
      return NextResponse.json({ error: 'not_eligible' }, { status: 403 })
    }
  }

  // Onsite: the hourly rate × hours, plus travel. Otherwise the service price.
  const total = (rate: number) => onsiteDetails ? onsiteSessionFee(rate, onsiteDetails.duration_hours) + travel : rate
  if (!acceptedAmounts(code, now).map(total).includes(expectedAmount)) {
    return NextResponse.json({ error: 'price_changed', amount: total(priceAt(code, now)) }, { status: 409 })
  }

  // ── Save: the database is the source of truth ──────────────────────────────
  const { data: saved, error: dbError } = await admin
    .from('coaching_bookings')
    .insert({
      user_id:        userId,
      name,
      email,
      service:        SERVICE_NAME_EN[code],
      wca_event:      wcaEvent,
      video_link:     videoLink,
      available_days: availableDays,
      preferred_time: preferredTime,
      secondary_time: secondaryTime,
      goal,
      amount_thb:     expectedAmount,
      ...onsiteDetails,
    })
    .select('id')
    .single()

  if (dbError || !saved) {
    console.error('Booking insert failed:', dbError)
    return jsonError('save_failed', 500)
  }

  // ── Notify Apps Script (sheet / email). Best-effort: the booking is already saved.
  let notified = false
  const scriptUrl = process.env.GOOGLE_SCRIPT_URL
  if (scriptUrl) {
    try {
      const res = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          bookingId:     saved.id,
          name, email,
          service:       SERVICE_NAME_EN[code],
          amount:        expectedAmount,
          goal:          goal ?? '',
          availableDate: availableDays ?? '',
          preferredTime: preferredTime ?? '',
          secondaryTime: secondaryTime ?? '',
          videoLink:     videoLink ?? '',
          wcaEvent:      wcaEvent ?? '',
          // Onsite only (empty otherwise)
          durationHours:   onsiteDetails?.duration_hours ?? '',
          locationType:    onsiteDetails?.location_type ?? '',
          placeName:       onsiteDetails?.place_name ?? '',
          locationAddress: onsiteDetails?.location_address ?? '',
          locationNotes:   onsiteDetails?.location_notes ?? '',
          mapLink:         onsiteDetails ? mapsLink(onsiteDetails.location_lat, onsiteDetails.location_lng) : '',
          travelFee:       onsiteDetails ? travel : '',
          receiptData,
          receiptName,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      notified = res.ok
      if (!res.ok) console.error('Apps Script returned', res.status, 'for booking', saved.id)
    } catch (err) {
      console.error('Apps Script forward failed for booking', saved.id, err)
    }
  } else {
    console.error('GOOGLE_SCRIPT_URL is not set; booking', saved.id, 'was saved but not forwarded')
  }

  return NextResponse.json({ ok: true, id: saved.id, amount: expectedAmount, notified })
}
