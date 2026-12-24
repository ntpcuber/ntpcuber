import type { Metadata } from 'next'
import ReviewClient from './ReviewClient'

export const metadata: Metadata = {
  title: 'Review your session',
  robots: { index: false, follow: false },
}

// /review?t=<code>                  the link in the review email
// /review?booking=<id>&session=<n>  "Leave a review" on the dashboard (signed in)
export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const q = await searchParams
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')
  return <ReviewClient token={one(q.t)} bookingId={one(q.booking)} session={one(q.session)} />
}
