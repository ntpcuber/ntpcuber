'use client'

// Lets a student pick a free live-session time: a strip of dates, then the
// free start times on that date. Times come from /api/slots (Bangkok time).
import { useEffect, useRef, useState } from 'react'
import type { ServiceCode } from '@/lib/coaching/pricing'

type Lang = 'en' | 'th'

const T = {
  en: {
    date: '📅 Choose a date',
    time: '⏰ Choose a start time',
    tz: 'Bangkok time (GMT+7)',
    full: 'Full',
    loading: 'Loading free times…',
    failed: "Couldn't load the free times.",
    retry: 'Try again',
    none: 'No free times in the next 3 weeks. Please message me on Facebook and we’ll find a time.',
    pickDate: 'Pick a date above to see its times.',
    setupMissing: 'Preview only: the sessions table isn’t set up yet, so booked times aren’t hidden.',
    weekly: (n: number) => `Mastery Pack: your ${n} sessions are at the same time every week, so only times that are free in all ${n} weeks are shown.`,
    yourWeeks: (n: number) => `Your ${n} sessions`,
  },
  th: {
    date: '📅 เลือกวันที่',
    time: '⏰ เลือกเวลาเริ่ม',
    tz: 'เวลาไทย (GMT+7)',
    full: 'เต็ม',
    loading: 'กำลังโหลดเวลาว่าง…',
    failed: 'โหลดเวลาว่างไม่สำเร็จ',
    retry: 'ลองใหม่',
    none: 'ไม่มีเวลาว่างใน 3 สัปดาห์ข้างหน้า กรุณาทักมาทางเพจ Facebook เพื่อนัดเวลา',
    pickDate: 'เลือกวันที่ด้านบนเพื่อดูเวลาว่าง',
    setupMissing: 'เฉพาะหน้า preview: ยังไม่ได้สร้างตาราง sessions เวลาที่ถูกจองแล้วจึงยังไม่ถูกซ่อน',
    weekly: (n: number) => `Mastery Pack: เรียน ${n} ครั้ง เวลาเดียวกันทุกสัปดาห์ จึงแสดงเฉพาะเวลาที่ว่างครบทั้ง ${n} สัปดาห์`,
    yourWeeks: (n: number) => `เวลาเรียนทั้ง ${n} ครั้ง`,
  },
}

const locale = (lang: Lang) => (lang === 'th' ? 'th-TH' : 'en-US')

function fmtDay(date: string, lang: Lang, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale(lang), { ...opts, timeZone: 'Asia/Bangkok' })
    .format(new Date(`${date}T12:00:00+07:00`))
}

/** "14:00" from "2026-12-20T14:00:00+07:00". */
const hhmm = (slot: string) => slot.slice(11, 16)

function endTime(slot: string, minutes: number) {
  const end = new Date(Date.parse(slot) + minutes * 60_000 + 7 * 3_600_000)
  return end.toISOString().slice(11, 16)
}

/** e.g. "Sat, Dec 19 · 14:00–15:00" */
export function fmtSlotRange(slot: string, minutes: number, lang: Lang) {
  const day = fmtDay(slot.slice(0, 10), lang, { weekday: 'short', month: 'short', day: 'numeric' })
  return `${day} · ${hhmm(slot)}–${endTime(slot, minutes)}`
}

/**
 * Every weekly session of a booking, e.g. "Sat, Dec 19 · 14:00–15:00" then
 * "Sat, Dec 26 · 14:00–15:00" … (Mastery Pack: 4 weeks in a row).
 */
export function fmtSlotWeeks(slot: string, minutes: number, weeks: number, lang: Lang): string[] {
  return Array.from({ length: Math.max(1, weeks) }, (_, k) => {
    const ms = Date.parse(slot) + k * 7 * 86_400_000
    const iso = new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16) + ':00+07:00'
    return fmtSlotRange(iso, minutes, lang)
  })
}

interface SlotData { durationMin: number; weeks?: number; days: string[]; slots: string[]; setupMissing?: boolean }

export default function SlotPicker({
  service, pricingPreview, lang, value, onChange, reloadKey, invalid, weekEvents,
}: {
  service: ServiceCode
  pricingPreview: string | null
  lang: Lang
  value: string
  onChange: (slot: string, durationMin: number) => void
  /** Change to fetch the times again (e.g. after a slot was taken). */
  reloadKey: number
  invalid?: boolean
  /** Two-event Mastery Pack: the event of each week, shown next to its date. */
  weekEvents?: string[]
}) {
  const t = T[lang]
  const [retry, setRetry] = useState(0)
  // Each result remembers which request it answers, so a new request shows "loading".
  const fetchKey = `${service}|${pricingPreview}|${reloadKey}|${retry}`
  const [result, setResult] = useState<{ key: string; data: SlotData | null; failed: boolean } | null>(null)
  const data = result?.key === fetchKey ? result.data : null
  const failed = result?.key === fetchKey && result.failed
  const [day, setDay] = useState(value ? value.slice(0, 10) : '')
  const valueRef = useRef(value)
  useEffect(() => { valueRef.current = value }, [value])

  useEffect(() => {
    let cancelled = false
    const qs = new URLSearchParams({ service })
    if (pricingPreview) qs.set('pricingDate', pricingPreview)
    fetch(`/api/slots?${qs}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: SlotData) => {
        if (cancelled) return
        setResult({ key: fetchKey, data: d, failed: false })
        const current = valueRef.current
        if (current && !d.slots.includes(current)) onChange('', d.durationMin)   // no longer free
        // Open the chosen date, else the first date with a free time.
        const keep = current && d.slots.includes(current) ? current.slice(0, 10) : ''
        setDay(keep || (d.slots[0]?.slice(0, 10) ?? ''))
      })
      .catch(() => { if (!cancelled) setResult({ key: fetchKey, data: null, failed: true }) })
    return () => { cancelled = true }
  }, [fetchKey]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) {
    return (
      <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950 dark:text-red-200">
        {t.failed}{' '}
        <button type="button" onClick={() => setRetry(n => n + 1)} className="font-bold underline">{t.retry}</button>
      </div>
    )
  }

  if (!data) {
    return (
      <div aria-busy="true">
        <p className="mb-3 text-neutral-600 dark:text-neutral-400">{t.loading}</p>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-[76px] w-16 shrink-0 animate-pulse rounded-2xl bg-neutral-200 dark:bg-neutral-800" />
          ))}
        </div>
      </div>
    )
  }

  if (data.slots.length === 0) {
    return <p className="rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 text-sm text-neutral-600 dark:text-neutral-400">{t.none}</p>
  }

  const daySlots = data.slots.filter(s => s.startsWith(day))
  const freeDays = new Set(data.slots.map(s => s.slice(0, 10)))
  const weeks = data.weeks ?? 1

  return (
    <div id="slot-group" className={`space-y-6 rounded-2xl ${invalid ? 'ring-2 ring-red-500/60 p-2 -m-2' : ''}`}>
      {data.setupMissing && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {t.setupMissing}
        </p>
      )}

      {weeks > 1 && (
        <p className="rounded-xl border border-indigo-500/30 bg-indigo-600/5 px-4 py-3 text-sm text-neutral-700 dark:text-neutral-300">
          {t.weekly(weeks)}
        </p>
      )}

      <div>
        <label className="block mb-3 text-lg font-bold text-neutral-900 dark:text-white">{t.date}</label>
        {/* Bleeds to the screen edge on phones so the strip scrolls naturally */}
        <div className="-mx-6 px-6 scroll-px-6 md:mx-0 md:px-0 md:scroll-px-0 flex gap-2 overflow-x-auto snap-x pb-2 [scrollbar-width:thin]" role="listbox" aria-label={t.date}>
          {data.days.map(d => {
            const free = freeDays.has(d)
            const active = d === day
            return (
              <button
                key={d}
                type="button"
                role="option"
                aria-selected={active}
                disabled={!free}
                onClick={() => setDay(d)}
                className={`snap-start shrink-0 w-16 rounded-2xl border py-2.5 text-center transition-colors ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : free
                      ? 'border-neutral-300 bg-white text-neutral-900 hover:border-indigo-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
                      : 'border-neutral-200 bg-neutral-100 text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/40 dark:text-neutral-600 cursor-not-allowed'
                }`}
              >
                <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-80">
                  {fmtDay(d, lang, { weekday: 'short' })}
                </span>
                <span className="block text-xl font-bold leading-tight">{Number(d.slice(8, 10))}</span>
                <span className="block text-[11px] opacity-80">
                  {free ? fmtDay(d, lang, { month: 'short' }) : t.full}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <label className="block mb-3 text-lg font-bold text-neutral-900 dark:text-white">
          {t.time} <span className="text-xs font-normal text-neutral-500">· {t.tz}</span>
        </label>
        {daySlots.length === 0 ? (
          <p className="text-sm text-neutral-500">{t.pickDate}</p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {daySlots.map(s => {
              const active = s === value
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(s, data.durationMin)}
                  className={`rounded-xl border px-2 py-3 text-center transition-colors ${
                    active
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-neutral-300 bg-white text-neutral-900 hover:border-indigo-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
                  }`}
                >
                  <span className="block font-bold">{hhmm(s)}</span>
                  <span className="block text-[11px] opacity-75">–{endTime(s, data.durationMin)}</span>
                </button>
              )
            })}
          </div>
        )}
        {weeks > 1 && value && data.slots.includes(value) && (
          <div className="mt-4 text-sm text-neutral-700 dark:text-neutral-300">
            <p className="mb-1 text-neutral-500">{t.yourWeeks(weeks)}</p>
            <ol className="list-decimal pl-5 space-y-0.5">
              {fmtSlotWeeks(value, data.durationMin, weeks, lang).map((w, i) => (
                <li key={w}>
                  {w}
                  {weekEvents?.[i] && <span className="font-bold text-indigo-600 dark:text-indigo-400"> · {weekEvents[i]}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}
