import AlgPage from '@/components/AlgPage'
import cllData from '@/lib/cllData'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '2×2 CLL Algorithms',
  alternates: { canonical: '/resources/2x2/cll' },
  description: 'Complete CLL algorithm set for 2×2 speedcubing — all 7 subsets with diagrams.',
}

export default function CLLPage() {
  return (
    <div className="bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 font-sans">

      {/* Hero */}
      <section className="pt-32 pb-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-center gap-12">
          <div className="md:w-1/2">
            <h1 className="text-4xl md:text-6xl font-bold mb-6">2x2 CLL</h1>
            <p className="text-neutral-600 dark:text-neutral-400 max-w-2xl text-lg">
              A Last Layer algorithm set where the first face is a solved layer.
            </p>
          </div>
          <div className="md:w-1/2 flex justify-center">
            <img
              src="/image/cll-page hero.png"
              alt="2x2 CLL case diagram"
              className="max-w-full rounded-xl shadow-lg"
            />
          </div>
        </div>
      </section>

      {/* Algorithm nav + sections — driven entirely by data */}
      <AlgPage sets={cllData} labelPrefix="CLL " />
    </div>
  )
}
