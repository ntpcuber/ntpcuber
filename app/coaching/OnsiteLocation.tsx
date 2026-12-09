'use client'
// Onsite booking, step 2: session length, where it happens, and the final price.
// The page never sees the travel tiers or the coach's base: it sends the chosen
// point to /api/onsite/quote and shows the total that comes back.

import { useRef, useState } from 'react'
import { FB_MESSENGER_URL } from '@/lib/contact'
import { ONSITE_HOURS, formatBaht, type OnsiteHours } from '@/lib/coaching/pricing'

export interface Place { label: string; lat: number; lng: number }

export type Quote =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; total: number }
  | { status: 'out_of_range' }
  | { status: 'error' }

export interface OnsiteState {
  hours: OnsiteHours | null
  locationType: 'home' | 'public' | ''
  placeName: string        // mall / building, public places only
  place: Place | null      // the point the price is for
  notes: string            // condo, floor, shop, landmark…
  quote: Quote
}

export const EMPTY_ONSITE: OnsiteState = {
  hours: null, locationType: '', placeName: '', place: null, notes: '', quote: { status: 'idle' },
}

/** Ready to go to payment: everything filled in and a price for this place. */
export function onsiteReady(s: OnsiteState) {
  return s.hours !== null && s.locationType !== '' && s.place !== null && s.quote.status === 'ok'
    && (s.locationType === 'home' || s.placeName.trim() !== '')
}

const text = {
  en: {
    hours: '⏱️ Session length',
    hoursOpt: (h: number) => (h === 1 ? '1 hour' : `${h} hours`),
    where: '📍 Where should the session be?',
    home: 'My place',
    homeDesc: 'Your home, condo or school',
    public: 'Public place',
    publicDesc: 'A mall, café, library…',
    placeName: 'Name of the mall or building',
    placeNameHint: "If it's a café or shop inside a mall, put the mall's name, e.g. \"Central World\".",
    placeNamePh: 'e.g. Central World',
    search: (t: 'home' | 'public' | '') => (t === 'public' ? '🔎 Find the mall or building on the map' : '🔎 Find your address'),
    searchPh: 'Address, condo, area or landmark',
    searchBtn: 'Search',
    searching: 'Searching…',
    useMine: 'Use my current location',
    locating: 'Finding you…',
    noResults: 'No places found. Try a nearby landmark or the area name.',
    lookupError: "Couldn't look up that address. Please try again.",
    geoError: "Couldn't get your location. Please search for the address instead.",
    pickOne: 'Choose the right place:',
    chosen: 'Session location',
    change: 'Change',
    notes: 'Directions (optional)',
    notesPh: 'Condo or building name, floor, shop, nearest landmark…',
    priceLoading: 'Calculating your price…',
    priceTitle: 'Your price',
    priceSub: (h: number) => `${h === 1 ? '1 hour' : `${h} hours`} onsite, including travel`,
    pickHours: 'Choose a session length to see your price.',
    outTitle: "This location is outside our onsite area",
    outBody: "Message us and we'll see what we can do.",
    outCta: 'Message us on Facebook →',
    priceError: "Couldn't work out the price. Please try again.",
    retry: 'Try again',
  },
  th: {
    hours: '⏱️ ระยะเวลาเรียน',
    hoursOpt: (h: number) => `${h} ชั่วโมง`,
    where: '📍 สถานที่เรียน',
    home: 'ที่พักของผู้เรียน',
    homeDesc: 'บ้าน คอนโด หรือโรงเรียน',
    public: 'สถานที่สาธารณะ',
    publicDesc: 'ห้าง คาเฟ่ ห้องสมุด ฯลฯ',
    placeName: 'ชื่อห้างหรืออาคาร',
    placeNameHint: 'หากเป็นคาเฟ่หรือร้านในห้าง กรุณาระบุชื่อห้าง เช่น "เซ็นทรัลเวิลด์"',
    placeNamePh: 'เช่น เซ็นทรัลเวิลด์',
    search: (t: 'home' | 'public' | '') => (t === 'public' ? '🔎 ค้นหาห้างหรืออาคารบนแผนที่' : '🔎 ค้นหาที่อยู่ของคุณ'),
    searchPh: 'ที่อยู่ ชื่อคอนโด ย่าน หรือสถานที่ใกล้เคียง',
    searchBtn: 'ค้นหา',
    searching: 'กำลังค้นหา…',
    useMine: 'ใช้ตำแหน่งปัจจุบันของฉัน',
    locating: 'กำลังหาตำแหน่ง…',
    noResults: 'ไม่พบสถานที่ ลองค้นหาด้วยสถานที่ใกล้เคียงหรือชื่อย่าน',
    lookupError: 'ค้นหาที่อยู่ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
    geoError: 'ไม่สามารถระบุตำแหน่งของคุณได้ กรุณาค้นหาที่อยู่แทน',
    pickOne: 'เลือกสถานที่ที่ถูกต้อง:',
    chosen: 'สถานที่เรียน',
    change: 'เปลี่ยน',
    notes: 'รายละเอียดเพิ่มเติม (ไม่บังคับ)',
    notesPh: 'ชื่อคอนโดหรืออาคาร ชั้น ร้าน จุดสังเกต…',
    priceLoading: 'กำลังคำนวณราคา…',
    priceTitle: 'ราคาของคุณ',
    priceSub: (h: number) => `เรียนนอกสถานที่ ${h} ชั่วโมง รวมค่าเดินทางแล้ว`,
    pickHours: 'เลือกระยะเวลาเรียนเพื่อดูราคา',
    outTitle: 'สถานที่นี้อยู่นอกพื้นที่ให้บริการ',
    outBody: 'ทักมาคุยกับเราได้เลย เราจะดูว่าช่วยได้อย่างไร',
    outCta: 'ทักแชทหาเราทาง Facebook →',
    priceError: 'คำนวณราคาไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
    retry: 'ลองใหม่',
  },
}

function mapEmbed(p: Place) {
  const d = 0.006
  const bbox = [p.lng - d, p.lat - d, p.lng + d, p.lat + d].map(n => n.toFixed(5)).join(',')
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${p.lat},${p.lng}`
}

export default function OnsiteLocation({ value, onChange, lang, pricingDate, inputCls }: {
  value: OnsiteState
  onChange: (next: OnsiteState) => void
  lang: 'en' | 'th'
  pricingDate: string | null
  inputCls: string
}) {
  const t = text[lang]
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[] | null>(null)
  const [busy, setBusy] = useState<'search' | 'locate' | null>(null)
  const [lookupMsg, setLookupMsg] = useState('')
  const quoteSeq = useRef(0)
  // Latest state, so an answer arriving later merges into what the student has now.
  // Only this component changes the onsite state, so set() keeps it current.
  const latest = useRef(value)

  function set(patch: Partial<OnsiteState>) {
    const next = { ...latest.current, ...patch }
    latest.current = next
    onChange(next)
  }

  /** Ask the server for the total; ignores answers to older requests. */
  async function requestQuote(hours: OnsiteHours | null, place: Place | null) {
    const seq = ++quoteSeq.current
    if (!hours || !place) { set({ hours, place, quote: { status: 'idle' } }); return }
    set({ hours, place, quote: { status: 'loading' } })
    let quote: Quote = { status: 'error' }
    try {
      const res = await fetch('/api/onsite/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: place.lat, lng: place.lng, hours, pricingDate: pricingDate ?? undefined }),
      })
      const r = await res.json().catch(() => ({})) as { ok?: boolean; total?: number; reason?: string }
      if (r.ok && typeof r.total === 'number') quote = { status: 'ok', total: r.total }
      else if (r.reason === 'out_of_range') quote = { status: 'out_of_range' }
    } catch { /* stays 'error' */ }
    if (seq === quoteSeq.current) set({ quote })
  }

  async function lookup(body: object, mode: 'search' | 'locate') {
    setBusy(mode); setLookupMsg(''); setResults(null)
    try {
      const res = await fetch('/api/onsite/places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, lang }),
      })
      const r = await res.json().catch(() => ({})) as { places?: Place[] }
      if (!res.ok || !Array.isArray(r.places)) { setLookupMsg(t.lookupError); return }
      if (mode === 'locate' && r.places[0]) { choose(r.places[0]); return }
      if (r.places.length === 0) setLookupMsg(t.noResults)
      else setResults(r.places)
    } catch {
      setLookupMsg(t.lookupError)
    } finally {
      setBusy(null)
    }
  }

  function search() {
    const q = query.trim()
    if (q.length < 3 || busy) return
    lookup({ query: q }, 'search')
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setLookupMsg(t.geoError); return }
    setBusy('locate'); setLookupMsg('')
    navigator.geolocation.getCurrentPosition(
      pos => lookup({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'locate'),
      () => { setBusy(null); setLookupMsg(t.geoError) },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  function choose(p: Place) {
    setResults(null); setQuery('')
    requestQuote(latest.current.hours, p)
  }

  const chip = (active: boolean) =>
    `px-5 py-3 rounded-full text-sm select-none transition-colors ${active
      ? 'bg-indigo-600 text-white'
      : 'bg-neutral-200 text-neutral-700 hover:bg-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'}`

  const { hours, locationType, place, quote } = value

  return (
    <div className="space-y-6">
      {/* Length */}
      <div>
        <span className="block mb-3 text-neutral-600 dark:text-neutral-400">{t.hours}</span>
        <div role="radiogroup" className="flex flex-wrap gap-3">
          {ONSITE_HOURS.map(h => (
            <button key={h} type="button" role="radio" aria-checked={hours === h}
              onClick={() => requestQuote(h, latest.current.place)} className={chip(hours === h)}>
              {t.hoursOpt(h)}
            </button>
          ))}
        </div>
      </div>

      {/* Where */}
      <div>
        <span className="block mb-3 text-neutral-600 dark:text-neutral-400">{t.where}</span>
        <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {([['home', t.home, t.homeDesc], ['public', t.public, t.publicDesc]] as const).map(([v, title, desc]) => (
            <button key={v} type="button" role="radio" aria-checked={locationType === v}
              onClick={() => set({ locationType: v })}
              className={`text-left rounded-xl border p-4 transition ${locationType === v
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10'
                : 'border-neutral-300 bg-white hover:border-indigo-400 dark:border-neutral-800 dark:bg-neutral-900'}`}>
              <span className="block font-bold text-neutral-900 dark:text-white">{title}</span>
              <span className="block text-sm text-neutral-500">{desc}</span>
            </button>
          ))}
        </div>
      </div>

      {locationType === 'public' && (
        <div>
          <label htmlFor="onsite-place-name" className="block mb-2 text-neutral-600 dark:text-neutral-400">{t.placeName}</label>
          <input id="onsite-place-name" type="text" required maxLength={200} value={value.placeName}
            onChange={e => set({ placeName: e.target.value })} placeholder={t.placeNamePh} className={inputCls} />
          <p className="mt-2 text-sm text-neutral-500">{t.placeNameHint}</p>
        </div>
      )}

      {locationType !== '' && (
        <div>
          <span className="block mb-2 text-neutral-600 dark:text-neutral-400">{place ? t.chosen : t.search(locationType)}</span>

          {place ? (
            <div className="rounded-xl border border-neutral-300 dark:border-neutral-800 overflow-hidden bg-white dark:bg-neutral-900">
              <iframe title={t.chosen} src={mapEmbed(place)} className="w-full h-52 border-0" loading="lazy" />
              <div className="flex items-start justify-between gap-3 p-4">
                <p className="text-sm text-neutral-700 dark:text-neutral-300 break-words">{place.label}</p>
                <button type="button" onClick={() => requestQuote(latest.current.hours, null)}
                  className="shrink-0 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                  {t.change}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex gap-3">
                <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
                  placeholder={t.searchPh} maxLength={200} className={inputCls} />
                <button type="button" onClick={search} disabled={query.trim().length < 3 || busy !== null}
                  className="shrink-0 px-5 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50 hover:bg-indigo-700 transition">
                  {busy === 'search' ? t.searching : t.searchBtn}
                </button>
              </div>
              <button type="button" onClick={useMyLocation} disabled={busy !== null}
                className="mt-3 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50">
                📌 {busy === 'locate' ? t.locating : t.useMine}
              </button>
              {lookupMsg && <p className="mt-3 text-sm text-red-500 dark:text-red-400">{lookupMsg}</p>}
              {results && (
                <div className="mt-3">
                  <p className="mb-2 text-sm text-neutral-500">{t.pickOne}</p>
                  <ul className="space-y-2">
                    {results.map((p, i) => (
                      <li key={i}>
                        <button type="button" onClick={() => choose(p)}
                          className="w-full text-left rounded-xl border border-neutral-300 bg-white p-3 text-sm text-neutral-700 hover:border-indigo-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 transition">
                          {p.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {place && (
        <div>
          <label htmlFor="onsite-notes" className="block mb-2 text-neutral-600 dark:text-neutral-400">{t.notes}</label>
          <textarea id="onsite-notes" rows={2} maxLength={500} value={value.notes}
            onChange={e => set({ notes: e.target.value })} placeholder={t.notesPh} className={`${inputCls} resize-none`} />
        </div>
      )}

      {/* Price */}
      {place && !hours && <p className="text-sm text-neutral-500">{t.pickHours}</p>}
      {quote.status === 'loading' && <p className="text-sm text-neutral-500" aria-live="polite">{t.priceLoading}</p>}
      {quote.status === 'ok' && hours && (
        <div className="rounded-2xl border border-indigo-300 bg-indigo-50 p-5 dark:border-indigo-500/40 dark:bg-indigo-500/10" aria-live="polite">
          <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">{t.priceTitle}</p>
          <p className="text-3xl font-bold text-indigo-600 dark:text-indigo-400">{formatBaht(quote.total)}</p>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">{t.priceSub(hours)}</p>
        </div>
      )}
      {quote.status === 'out_of_range' && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-400/40 dark:bg-amber-400/10" aria-live="polite">
          <p className="font-bold text-amber-800 dark:text-amber-200">{t.outTitle}</p>
          <p className="text-sm text-amber-800 dark:text-amber-200 mb-2">{t.outBody}</p>
          <a href={FB_MESSENGER_URL} target="_blank" rel="noreferrer" className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">{t.outCta}</a>
        </div>
      )}
      {quote.status === 'error' && (
        <p className="text-sm text-red-500 dark:text-red-400" aria-live="polite">
          {t.priceError}{' '}
          <button type="button" onClick={() => requestQuote(latest.current.hours, latest.current.place)} className="font-semibold underline">{t.retry}</button>
        </p>
      )}
    </div>
  )
}
