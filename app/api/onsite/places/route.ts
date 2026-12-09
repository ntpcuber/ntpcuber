// app/api/onsite/places/route.ts
// Address lookup for onsite bookings. Send { query } to search, or { lat, lng }
// for the address of the student's current location. Returns places only:
// no distances or prices.
import { NextResponse } from 'next/server'
import { jsonError, readJsonObject } from '@/lib/server/adminAuth'
import { isLatLng, onsiteEnabled, reversePlace, searchPlaces } from '@/lib/server/onsite'

export async function POST(req: Request) {
  if (!onsiteEnabled()) return jsonError('onsite_unavailable', 503)
  const body = await readJsonObject(req)
  if (!body) return jsonError('Invalid request', 400)
  const lang = body.lang === 'th' ? 'th' : 'en'

  try {
    if (typeof body.query === 'string') {
      const query = body.query.trim()
      if (query.length < 3 || query.length > 200) return jsonError('Please type at least 3 characters', 400)
      return NextResponse.json({ places: await searchPlaces(query, lang) })
    }

    const at = { lat: body.lat, lng: body.lng }
    if (!isLatLng(at)) return jsonError('Location must be in Thailand', 400)
    const place = await reversePlace(at, lang)
    // Keep the student's own point; the lookup only supplies the address text.
    return NextResponse.json({ places: [{ lat: at.lat, lng: at.lng, label: place?.label ?? `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}` }] })
  } catch (err) {
    console.error('Address lookup failed:', err)
    return jsonError('lookup_failed', 502)
  }
}
