import { connection } from 'next/server'
import CoachingClient from './CoachingClient'
import { getPricingSnapshot } from '@/lib/coaching/pricing'
import { resolvePricingDate } from '@/lib/server/pricingDate'
import { publishedTestimonials } from '@/lib/server/reviews'

// Prices depend on the date (the year-end promo switches on and off by itself),
// so this page is rendered per request instead of once at build time.
export default async function CoachingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await connection()
  const { pricingDate } = await searchParams
  const { now, preview } = resolvePricingDate(pricingDate)
  const testimonials = await publishedTestimonials()
  return <CoachingClient pricing={getPricingSnapshot(now)} pricingPreview={preview} testimonials={testimonials} />
}
