// lib/coaching/status.ts
// Booking statuses, Meet links and session counts, shared by the admin API,
// the admin page, the student dashboard and the booking route.
// The database check constraint repeats BOOKING_STATUSES (see migrations).
import { SERVICE_CODES, SERVICE_NAME_EN, isCritique, type ServiceCode } from './pricing'

export const BOOKING_STATUSES = ['pending', 'confirmed', 'ongoing', 'completed', 'cancelled'] as const
export type BookingStatus = typeof BOOKING_STATUSES[number]

export function isBookingStatus(v: unknown): v is BookingStatus {
  return typeof v === 'string' && (BOOKING_STATUSES as readonly string[]).includes(v)
}

/** Booking not finished yet: promo use-by dates still apply. */
export const OPEN_STATUSES: readonly BookingStatus[] = ['pending', 'confirmed', 'ongoing']
/** Booking scheduled or underway: the student sees the Meet link and session time. */
export const ACTIVE_STATUSES: readonly BookingStatus[] = ['confirmed', 'ongoing']
/** Counts towards the returning-client price. */
export const PAID_STATUSES: readonly BookingStatus[] = ['confirmed', 'ongoing', 'completed']

/** The service code for a saved booking, from its English service name. */
export function serviceCodeOf(service: string): ServiceCode | null {
  return SERVICE_CODES.find(c => SERVICE_NAME_EN[c] === service) ?? null
}

/** How many sessions a booking includes (4 for the Mastery Pack, otherwise 1). */
export function sessionsTotal(service: string): number {
  const code = serviceCodeOf(service)
  if (code) return code === 'pack_4' ? 4 : 1
  return /4 Sessions|4 ครั้ง/i.test(service) ? 4 : 1
}

/** Live sessions (online on Google Meet, or onsite); critiques aren't. */
export function isLiveService(service: string): boolean {
  const code = serviceCodeOf(service)
  if (code) return !isCritique(code)
  return !/critique/i.test(service)
}

/** Onsite sessions happen in person: no Meet link, but a place. */
export function isOnsiteService(service: string): boolean {
  return serviceCodeOf(service) === 'onsite'
}

/** Live sessions on Google Meet (online only). */
export function usesMeet(service: string): boolean {
  return isLiveService(service) && !isOnsiteService(service)
}

/** Google Maps link for a pinned point. */
export function mapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}

/** A Google Meet URL, e.g. https://meet.google.com/abc-defg-hij (matches the DB check). */
export const MEET_LINK_RE = /^https:\/\/meet\.google\.com\/[A-Za-z0-9/?=&._-]+$/

// ─── Session time (always Bangkok time) ──────────────────────────────────────

/** Stored timestamp → value for <input type="datetime-local"> in Bangkok time. */
export function toBangkokInput(iso: string | null | undefined): string {
  if (!iso) return ''
  // sv-SE formats as "2026-12-20 18:00"
  const s = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Bangkok',
  }).format(new Date(iso))
  return s.replace(' ', 'T')
}

/** <input type="datetime-local"> value, read as Bangkok time → ISO string ('' stays ''). */
export function fromBangkokInput(value: string): string {
  return value ? `${value}:00+07:00` : ''
}

/** e.g. "Sat, Dec 20, 18:00" / "ส. 20 ธ.ค. 18:00", in Bangkok time. */
export function fmtSessionTime(iso: string, lang: 'en' | 'th'): string {
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Bangkok',
  }).format(new Date(iso))
}
