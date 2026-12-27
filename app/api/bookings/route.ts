// app/api/bookings/route.ts
// Creates a coaching booking. The price is decided here, never by the browser:
// the client sends the amount it showed (and the student paid), and it must
// match today's price, or the previous price within the grace window.
import { NextResponse } from 'next/server'
import { getAdminClient, jsonError, readJsonObject } from '@/lib/server/adminAuth'
import { resolvePricingDate } from '@/lib/server/pricingDate'
import { PAID_STATUSES, fmtWeeklySessions } from '@/lib/coaching/status'
import {
  SERVICE_NAME_EN, acceptedAmounts, isCritique, isServiceCode, priceAt,
} from '@/lib/coaching/pricing'
import { isFreeSlot, toSlotIso, weeklyStarts } from '@/lib/coaching/slots'
import { coachingRules, isMissingTable, isOverlap, loadBusy, slotInput } from '@/lib/server/sessions'
import { callAppsScript } from '@/lib/server/appsScript'
import { eventsLabel, isCoachingEvent, joinEvents } from '@/lib/coaching/events'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_RECEIPT_BASE64 = 3_000_000 // ~2.2 MB of image data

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
  let slotStart: string | null = null      // "2026-12-20T14:00:00+07:00"
  let goal: string | null = null

  if (critique) {
    videoLink = str(body.videoLink, 500)
    if (!videoLink || !/^https?:\/\//i.test(videoLink)) return jsonError('A video link is required', 400)
  } else {
    wcaEvent = str(body.wcaEvent, 50)
    if (!wcaEvent || !isCoachingEvent(wcaEvent)) return jsonError('Please choose a WCA event', 400)

    // Mastery Pack only: a second event, for sessions 2 and 4.
    const second = optStr(body.wcaEvent2, 50)
    if (second !== null) {
      if (code !== 'pack_4') return jsonError('Only the Mastery Pack can have two events', 400)
      if (!second || !isCoachingEvent(second) || second === wcaEvent) {
        return jsonError('Please choose two different WCA events', 400)
      }
      wcaEvent = joinEvents(wcaEvent, second)
    }

    const slot = str(body.slotStart, 40)
    if (!slot || Number.isNaN(Date.parse(slot))) return jsonError('Please choose a session time', 400)
    slotStart = toSlotIso(Date.parse(slot))

    const g = optStr(body.goal, 1000)
    if (g === undefined) return jsonError('Goal is too long', 400)
    goal = g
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

  if (!acceptedAmounts(code, now).includes(expectedAmount)) {
    return NextResponse.json({ error: 'price_changed', amount: priceAt(code, now) }, { status: 409 })
  }

  // ── Session time: must still be free ───────────────────────────────────────
  const input = slotStart ? slotInput(code, new Date(), now, []) : null
  if (slotStart && input) {
    // Time off includes the coach's WCA competition days, as on the booking form.
    const [rules, { busy, missingTable, error }] = await Promise.all([
      coachingRules(),
      loadBusy(admin, new Date(), { weeks: input.weeks }),
    ])
    if (missingTable) return jsonError('setup_required', 503)
    if (error) {
      console.error('Loading sessions failed:', error)
      return jsonError('save_failed', 500)
    }
    if (!isFreeSlot(slotStart, { ...input, rules, busy })) {
      return NextResponse.json({ error: 'slot_taken' }, { status: 409 })
    }
  }
  const startMs = slotStart ? Date.parse(slotStart) : 0
  const sessionMs = input ? input.durationMin * 60_000 : 0
  const endMs = startMs + sessionMs
  // Every session this booking holds: one, or four weeks in a row for the Mastery Pack.
  const starts = slotStart && input ? weeklyStarts(startMs, input.weeks) : []
  // Older admin views and the Apps Script sheet read these columns.
  const availableDays = slotStart ? [WEEKDAYS[new Date(startMs + 7 * 3_600_000).getUTCDay()]] : null
  const preferredTime = slotStart ? slotStart.slice(11, 16) : null
  const slotLabel = slotStart
    ? `${slotStart.slice(0, 10)} ${preferredTime}–${toSlotIso(endMs).slice(11, 16)} (Bangkok)` +
      (starts.length > 1 ? `, weekly ×${starts.length}` : '')
    : ''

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
      goal,
      amount_thb:     expectedAmount,
      ...(slotStart ? { session_at: new Date(startMs).toISOString() } : {}),
    })
    .select('id')
    .single()

  if (dbError || !saved) {
    console.error('Booking insert failed:', dbError)
    return jsonError('save_failed', 500)
  }

  // ── Reserve the slot(s). The database refuses overlaps, so if another student
  //    got there a moment earlier, undo the booking and ask for another time.
  //    All weeks go in one insert (one SQL statement), so either every week is
  //    held or none is.
  if (starts.length > 0) {
    const { error: sessionError } = await admin.from('coaching_sessions').insert(
      starts.map(s => ({
        booking_id: saved.id,
        starts_at:  new Date(s).toISOString(),
        ends_at:    new Date(s + sessionMs).toISOString(),
      })),
    )
    if (sessionError) {
      await admin.from('coaching_bookings').delete().eq('id', saved.id)
      if (isOverlap(sessionError)) return NextResponse.json({ error: 'slot_taken' }, { status: 409 })
      console.error('Session insert failed for booking', saved.id, sessionError)
      return jsonError(isMissingTable(sessionError) ? 'setup_required' : 'save_failed', 500)
    }
  }

  // ── Notify Apps Script (sheet / email). Best-effort: the booking is already saved.
  const endIso = slotStart ? new Date(endMs).toISOString() : ''
  const reply = await callAppsScript('booking', {
    bookingId:     saved.id,
    name, email,
    service:       SERVICE_NAME_EN[code],
    amount:        expectedAmount,
    goal:          goal ?? '',
    availableDate: availableDays ?? '',
    preferredTime: slotLabel || (preferredTime ?? ''),
    secondaryTime: '',
    sessionStart:  slotStart ?? '',
    sessionWhenEn: slotStart ? fmtWeeklySessions(slotStart, endIso, starts.length, 'en') : '',
    sessionWhenTh: slotStart ? fmtWeeklySessions(slotStart, endIso, starts.length, 'th') : '',
    videoLink:     videoLink ?? '',
    wcaEvent:      eventsLabel(wcaEvent),
    receiptData,
    receiptName,
  }, 15_000)
  const notified = reply.ok
  if (!reply.ok) console.error('Apps Script failed for booking', saved.id, reply.error)

  return NextResponse.json({ ok: true, id: saved.id, amount: expectedAmount, notified })
}
