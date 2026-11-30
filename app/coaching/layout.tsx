import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: "1-on-1 Rubik's Cube Coaching",
  description: "Personal 1-on-1 speedcubing coaching from Thailand's top competitor. Structured training plans for every WCA event to break your personal records.",
  alternates: { canonical: '/coaching' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
