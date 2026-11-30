import type { Metadata } from 'next'
import PageGlow from '@/components/PageGlow'

export const metadata: Metadata = {
  title: { default: "Speedcubing Algorithm Resources", template: '%s | NTP Cuber' },
  description: 'Free speedcubing algorithm sheets with diagrams: 2×2 CLL, EG-1, EG-2, 3×3 ZBLL and Megaminx 4LLL, organized for efficient practice.',
  alternates: { canonical: '/resources' },
}

// Applies the glow to every /resources page (index, 2x2, 3x3 and Megaminx).
export default function ResourcesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageGlow />
      {children}
    </>
  )
}
