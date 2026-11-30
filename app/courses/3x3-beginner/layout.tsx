import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: "3x3 Beginner's Method Course (Free)",
  description: "Free 9-lesson video course: learn to solve the 3x3 Rubik's Cube step by step with the beginner's method, taught in Thai.",
  alternates: { canonical: '/courses/3x3-beginner' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
