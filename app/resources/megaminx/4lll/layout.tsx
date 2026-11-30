import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: "Megaminx 4LLL Algorithms",
  description: "Megaminx 4-Look Last Layer (4LLL) algorithms with diagrams: edge orientation, corner orientation, edge and corner permutation.",
  alternates: { canonical: '/resources/megaminx/4lll' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
