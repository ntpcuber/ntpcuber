// lib/server/pricingDate.ts
// Which moment prices are calculated for.
//
// Production always uses the real time. Anywhere else (local dev, Vercel
// preview deployments) a `pricingDate` value such as "2026-12-20" or
// "2026-12-20T09:00" (Bangkok time) can be passed to preview another period,
// e.g. /coaching?pricingDate=2026-12-20 to see the promo before it starts.
import 'server-only'

export function previewAllowed() {
  const vercelEnv = process.env.VERCEL_ENV          // 'production' | 'preview' | 'development' on Vercel
  if (vercelEnv) return vercelEnv !== 'production'
  return process.env.NODE_ENV !== 'production'      // local `next dev`
}

export function resolvePricingDate(param: unknown): { now: Date; preview: string | null } {
  const real = { now: new Date(), preview: null }
  if (typeof param !== 'string' || !param || !previewAllowed()) return real

  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(param)
  if (!m) return real
  const d = new Date(`${m[1]}T${m[2] ?? '12:00'}:00+07:00`)
  return Number.isNaN(d.getTime()) ? real : { now: d, preview: param }
}
