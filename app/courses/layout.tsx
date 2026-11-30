import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { default: "Rubik's Cube Video Courses", template: '%s | NTP Cuber' },
  description: "Structured speedcubing video courses that take you from hobbyist to podium contender, taught in Thai by a competitive speedcuber.",
  alternates: { canonical: '/courses' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
