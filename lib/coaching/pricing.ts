// lib/coaching/pricing.ts
// The single source of truth for coaching prices.
//
// Prices change by date (Bangkok time). The server decides which period is
// active and hands the page a snapshot; /api/bookings uses the same functions
// to check the amount at submit time. To change a price, edit PERIODS below.

export const SERVICE_CODES = [
  'critique_written',
  'critique_video',
  'live_30',
  'live_60',
  'live_60_return',
  'pack_4',
  'onsite',
] as const

export type ServiceCode = typeof SERVICE_CODES[number]
export type Prices = Record<ServiceCode, number>

export function isServiceCode(v: unknown): v is ServiceCode {
  return typeof v === 'string' && (SERVICE_CODES as readonly string[]).includes(v)
}

export function isCritique(code: ServiceCode) {
  return code === 'critique_written' || code === 'critique_video'
}

/** Onsite coaching: the price is per hour, plus a travel fee the server works out. */
export function isOnsite(code: ServiceCode) {
  return code === 'onsite'
}

/** Session lengths (hours) an onsite booking can be. */
export const ONSITE_HOURS = [1, 1.5, 2] as const
export type OnsiteHours = typeof ONSITE_HOURS[number]

/** Days an onsite session can be on: weekends only. */
export const ONSITE_DAYS = ['Sat', 'Sun'] as const

export function isOnsiteDay(v: unknown): boolean {
  return typeof v === 'string' && (ONSITE_DAYS as readonly string[]).includes(v)
}

export function isOnsiteHours(v: unknown): v is OnsiteHours {
  return typeof v === 'number' && (ONSITE_HOURS as readonly number[]).includes(v)
}

/** Session part of an onsite price (hourly rate × hours), in whole baht. */
export function onsiteSessionFee(hourlyRate: number, hours: OnsiteHours) {
  return Math.round(hourlyRate * hours)
}

// English name saved in coaching_bookings.service (same in both languages,
// so admin, the dashboard and the returning-client check stay consistent).
export const SERVICE_NAME_EN: Record<ServiceCode, string> = {
  critique_written: 'Written Critique (Video Analysis)',
  critique_video:   'Video Critique (Video Analysis)',
  live_30:          'Live 1-on-1 Session (30-Min)',
  live_60:          'Live 1-on-1 Session (1 Hour)',
  live_60_return:   'Live 1-on-1 Session (1 Hour) — Return Client',
  pack_4:           'Mastery Pack Live 1-on-1 (4 Sessions)',
  onsite:           'Onsite 1-on-1 Session',
}

// ─── Price periods ───────────────────────────────────────────────────────────
// Each period runs from its startsAt until the next one starts.

type PeriodId = 'standard' | 'promo_2026' | 'from_2027_01_05'

interface PricePeriod {
  id: PeriodId
  startsAt: string | null   // ISO with +07:00 (Bangkok); null = always
  promo: boolean
  prices: Prices
}

const STANDARD: Prices = {
  critique_written: 200,
  critique_video:   360,
  live_30:          240,
  live_60:          420,
  live_60_return:   390,
  pack_4:           1550,
  onsite:           650,   // per hour; the travel fee is added by the server
}

const PERIODS: PricePeriod[] = [
  { id: 'standard', startsAt: null, promo: false, prices: STANDARD },
  {
    id: 'promo_2026',
    startsAt: '2026-12-16T00:00:00+07:00',
    promo: true,
    prices: { ...STANDARD, live_60: 350, live_60_return: 350, pack_4: 1290 },
  },
  {
    id: 'from_2027_01_05',
    startsAt: '2027-01-05T00:00:00+07:00',
    promo: false,
    prices: {
      critique_written: 250,
      critique_video:   420,
      live_30:          290,
      live_60:          500,
      live_60_return:   450,
      pack_4:           1800,
      onsite:           650,
    },
  },
]

// Sessions bought at the promo price must be used by these dates (shown in the terms).
export const PROMO_USE_BY = {
  single: '2027-01-31T00:00:00+07:00',
  pack:   '2027-02-28T00:00:00+07:00',
}

// Students pay by QR before they submit, so for this long after a price change
// the booking route still accepts the previous price.
export const PRICE_CHANGE_GRACE_MS = 2 * 60 * 60 * 1000

function startMs(p: PricePeriod) {
  return p.startsAt === null ? -Infinity : Date.parse(p.startsAt)
}

function periodIndexAt(date: Date) {
  const t = date.getTime()
  let idx = 0
  PERIODS.forEach((p, i) => { if (startMs(p) <= t) idx = i })
  return idx
}

export function priceAt(code: ServiceCode, date: Date): number {
  return PERIODS[periodIndexAt(date)].prices[code]
}

/** Amounts the booking route accepts: today's price and, during the grace window, the previous one. */
export function acceptedAmounts(code: ServiceCode, now: Date): number[] {
  const current = priceAt(code, now)
  const earlier = priceAt(code, new Date(now.getTime() - PRICE_CHANGE_GRACE_MS))
  return current === earlier ? [current] : [current, earlier]
}

// ─── Snapshot for the page ───────────────────────────────────────────────────

type Lang = 'en' | 'th'

export interface PricingSnapshot {
  periodId: PeriodId
  promo: boolean
  prices: Prices
  /** During the promo: the regular price each discounted service is compared with. */
  compareAt: Partial<Prices>
  /** During the promo: the prices that take over when it ends. */
  next: Prices | null
  /** Date labels, already formatted in Bangkok time for both languages. */
  labels: Record<Lang, {
    promoStart: string
    promoLastDay: string
    nextStart: string
    useBySingle: string
    useByPack: string
  }>
}

export function fmtDate(iso: string | null, lang: Lang, minusOneDay = false) {
  if (!iso) return ''
  const d = new Date(Date.parse(iso) - (minusOneDay ? 24 * 60 * 60 * 1000 : 0))
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Bangkok',
  }).format(d)
}

export function getPricingSnapshot(now: Date): PricingSnapshot {
  const idx = periodIndexAt(now)
  const period = PERIODS[idx]
  const nextPeriod = PERIODS[idx + 1] ?? null

  const compareAt: Partial<Prices> = {}
  if (period.promo) {
    // Compare with the last non-promo period before this one.
    const regularPrices = [...PERIODS.slice(0, idx)].reverse().find(p => !p.promo)?.prices ?? STANDARD
    for (const code of SERVICE_CODES) {
      if (period.prices[code] < regularPrices[code]) compareAt[code] = regularPrices[code]
    }
  }

  // Labels for the promo window and the period after it.
  const promoPeriod = PERIODS.find(p => p.promo)!
  const promoIdx = PERIODS.indexOf(promoPeriod)
  const afterPromo = PERIODS[promoIdx + 1]
  const labels = {} as PricingSnapshot['labels']
  for (const lang of ['en', 'th'] as const) {
    labels[lang] = {
      promoStart:   fmtDate(promoPeriod.startsAt, lang),
      promoLastDay: fmtDate(afterPromo?.startsAt ?? null, lang, true),
      nextStart:    fmtDate(afterPromo?.startsAt ?? null, lang),
      useBySingle:  fmtDate(PROMO_USE_BY.single, lang),
      useByPack:    fmtDate(PROMO_USE_BY.pack, lang),
    }
  }

  return {
    periodId: period.id,
    promo: period.promo,
    prices: period.prices,
    compareAt,
    next: period.promo && nextPeriod ? nextPeriod.prices : null,
    labels,
  }
}

export function formatBaht(n: number) {
  return '฿' + n.toLocaleString('en-US')
}

// ─── Use-by dates for promo bookings (student dashboard) ─────────────────────

/**
 * If a saved booking was bought at a promo price, returns the ISO date it must
 * be used by (PROMO_USE_BY), otherwise null. Matches on the English service
 * name saved by /api/bookings, the amount, and when it was booked.
 */
export function promoUseBy(service: string, amount: number | null | undefined, bookedAt: string): string | null {
  const code = SERVICE_CODES.find(c => SERVICE_NAME_EN[c] === service)
  if (!code || typeof amount !== 'number') return null

  const t = Date.parse(bookedAt)
  for (let i = 0; i < PERIODS.length; i++) {
    const p = PERIODS[i]
    if (!p.promo) continue
    const regular = [...PERIODS.slice(0, i)].reverse().find(q => !q.promo)?.prices ?? STANDARD
    const end = PERIODS[i + 1] ? startMs(PERIODS[i + 1]) + PRICE_CHANGE_GRACE_MS : Infinity
    const inWindow = t >= startMs(p) && t < end
    if (inWindow && amount === p.prices[code] && p.prices[code] < regular[code]) {
      return code === 'pack_4' ? PROMO_USE_BY.pack : PROMO_USE_BY.single
    }
  }
  return null
}
