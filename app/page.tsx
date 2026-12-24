import { connection } from 'next/server'
import HomeClient from './HomeClient'
import { getPricingSnapshot } from '@/lib/coaching/pricing'
import { resolvePricingDate } from '@/lib/server/pricingDate'
import { publishedTestimonials } from '@/lib/server/reviews'

// The hero shows the year-end promo banner only while the promo period is
// active, so this page is rendered per request (like /coaching) instead of
// once at build time. On preview/local builds, ?pricingDate=YYYY-MM-DD shows
// another period.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await connection()
  const { pricingDate } = await searchParams
  const { now } = resolvePricingDate(pricingDate)
  const testimonials = await publishedTestimonials()
  return <HomeClient pricing={getPricingSnapshot(now)} testimonials={testimonials} />
}
