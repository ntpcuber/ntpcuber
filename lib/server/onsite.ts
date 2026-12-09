// lib/server/onsite.ts
// Onsite coaching: travel fee and address lookup. Server only.
//
// The travel tiers and the coach's base location are private: they come from
// environment variables (the repository is public) and never reach the
// browser. The page only ever receives the final price for a location.
//
//   ONSITE_TRAVEL_TIERS  e.g. "5:50,10:120,15:200"
//                        = up to 5 km → ฿50, up to 10 km → ฿120, up to 15 km → ฿200.
//                        Further than the last tier is not bookable online.
//                        Not set → onsite booking is switched off.
//   ONSITE_BASE_LAT / ONSITE_BASE_LNG
//                        The coach's base. Not set → PLACEHOLDER_BASE (testing only).
import 'server-only'

export interface LatLng { lat: number; lng: number }
interface Tier { maxKm: number; fee: number }

// Placeholder for testing: Victory Monument, Bangkok. Set ONSITE_BASE_LAT/LNG
// to the real location before going live.
const PLACEHOLDER_BASE: LatLng = { lat: 13.7650, lng: 100.5383 }

function readTiers(): Tier[] | null {
  const raw = process.env.ONSITE_TRAVEL_TIERS
  if (!raw) return null
  const tiers: Tier[] = []
  for (const part of raw.split(',')) {
    const m = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+)\s*$/.exec(part)
    if (!m) { console.error('ONSITE_TRAVEL_TIERS is malformed; onsite booking is off'); return null }
    tiers.push({ maxKm: Number(m[1]), fee: Number(m[2]) })
  }
  tiers.sort((a, b) => a.maxKm - b.maxKm)
  return tiers.length ? tiers : null
}

function readBase(): LatLng {
  const lat = Number(process.env.ONSITE_BASE_LAT)
  const lng = Number(process.env.ONSITE_BASE_LNG)
  if (process.env.ONSITE_BASE_LAT && process.env.ONSITE_BASE_LNG && isLatLng({ lat, lng })) return { lat, lng }
  return PLACEHOLDER_BASE
}

/** Onsite booking is offered only when the travel tiers are configured. */
export function onsiteEnabled() {
  return readTiers() !== null
}

/** Rough box around Thailand: anything outside is rejected before any maths. */
export function isLatLng(v: { lat: unknown; lng: unknown }): v is LatLng {
  return typeof v.lat === 'number' && typeof v.lng === 'number'
    && Number.isFinite(v.lat) && Number.isFinite(v.lng)
    && v.lat >= 5 && v.lat <= 21 && v.lng >= 97 && v.lng <= 106
}

/** Straight-line (great-circle) distance in km. */
function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export type TravelResult =
  | { ok: true; fee: number }
  | { ok: false; reason: 'out_of_range' | 'disabled' }

/** Travel fee for a student's location: the first tier whose radius contains it. */
export function travelFee(to: LatLng): TravelResult {
  const tiers = readTiers()
  if (!tiers) return { ok: false, reason: 'disabled' }
  const km = distanceKm(readBase(), to)
  const tier = tiers.find(t => km <= t.maxKm)
  return tier ? { ok: true, fee: tier.fee } : { ok: false, reason: 'out_of_range' }
}

// ─── Address lookup (OpenStreetMap Nominatim) ────────────────────────────────
// Free, no key. Usage policy: identify the app and keep to ~1 request a second,
// so the page only searches when the student presses Search.

const NOMINATIM = 'https://nominatim.openstreetmap.org'
const USER_AGENT = 'NTPCuber-booking/1.0 (+https://ntpcuber.vercel.app)'

export interface Place extends LatLng { label: string }

async function nominatim(path: string, lang: 'en' | 'th'): Promise<unknown> {
  const res = await fetch(`${NOMINATIM}${path}`, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': lang === 'th' ? 'th,en' : 'en,th' },
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Nominatim ${res.status}`)
  return res.json()
}

function toPlace(row: unknown): Place | null {
  if (!row || typeof row !== 'object') return null
  const r = row as { lat?: unknown; lon?: unknown; display_name?: unknown }
  const p = { lat: Number(r.lat), lng: Number(r.lon) }
  if (!isLatLng(p) || typeof r.display_name !== 'string') return null
  return { ...p, label: r.display_name.slice(0, 300) }
}

/** Up to 5 places in Thailand matching the text. */
export async function searchPlaces(query: string, lang: 'en' | 'th'): Promise<Place[]> {
  const q = new URLSearchParams({ q: query, format: 'jsonv2', countrycodes: 'th', limit: '5' })
  const rows = await nominatim(`/search?${q}`, lang)
  return Array.isArray(rows) ? rows.map(toPlace).filter((p): p is Place => p !== null) : []
}

/** Address for a point (used for "Use my current location"). */
export async function reversePlace(at: LatLng, lang: 'en' | 'th'): Promise<Place | null> {
  const q = new URLSearchParams({ lat: String(at.lat), lon: String(at.lng), format: 'jsonv2', zoom: '18' })
  return toPlace(await nominatim(`/reverse?${q}`, lang))
}
