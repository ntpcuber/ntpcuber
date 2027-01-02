import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Cubing Notation: 3x3, 2x2, Skewb, Megaminx',
  description: "Learn cubing notation with a 3D puzzle: tap a move such as R, U', Rw, M, a Skewb corner turn or Megaminx R++ and watch it turn exactly as it means. WCA notation for 3x3, 2x2, Skewb and Megaminx, plus Rubikskewb notation.",
  alternates: { canonical: '/resources/notation' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
