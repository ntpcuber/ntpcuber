'use client'

import Link from 'next/link'
import { useScrollReveal } from '@/hooks/useScrollReveal'
import { useLang } from '@/context/LanguageContext'

const content = {
  en: {
    heroTitle: 'My Cubing Resources',
    heroDesc: 'Algorithm sets I use, organized by event and difficulty, designed for efficient practice.',
    sectionNotation: 'Learn Notation',
    notation3x3: 'Notation: 3×3, 2×2, Skewb, Megaminx',
    notation3x3Desc: 'Tap a move and watch a 3D puzzle turn exactly as it means. Covers WCA notation for each puzzle, plus Rubikskewb notation for Skewb.',
    section2x2: '2×2 Cube: EG Method',
    section3x3: '3×3 Cube',
    sectionMega: 'Megaminx: 4 Look Last Layer',
    comingSoon: 'Coming Soon',
  },
  th: {
    heroTitle: 'คลังสูตรรูบิก',
    heroDesc: 'รวมเซตสูตรที่ผมใช้ แบ่งตามประเภทและความยาก เพื่อการฝึกซ้อมที่มีประสิทธิภาพ',
    sectionNotation: 'เรียนสัญลักษณ์การหมุน',
    notation3x3: 'สัญลักษณ์: 3×3, 2×2, Skewb, Megaminx',
    notation3x3Desc: 'กดท่าหมุนแล้วดูรูบิก 3 มิติหมุนตามความหมายจริง ครอบคลุมสัญลักษณ์แบบ WCA ของแต่ละประเภท และสัญลักษณ์แบบ Rubikskewb สำหรับ Skewb',
    section2x2: 'รูบิก 2×2: วิธี EG',
    section3x3: 'รูบิก 3×3',
    sectionMega: 'Megaminx: แก้แถวสุดท้ายด้วย 4 ขั้นตอน',
    comingSoon: 'เร็ว ๆ นี้',
  },
}

const sets2x2 = [
  { slug: 'cll', label: 'CLL', desc: 'Last layer algorithms with a solved first layer.', img: '/image/face-cll.png' },
  { slug: 'eg1', label: 'EG-1', desc: 'Last layer algorithms with an adjacently swapped solved face.', img: '/image/face-eg1.png' },
  { slug: 'eg2', label: 'EG-2/Anti-CLL', desc: 'Last layer algorithms with a diagonally swapped solved face.', img: '/image/face-eg2.png' },
]

const sets3x3 = [
  { slug: 'zbll', label: 'ZBLL', desc: 'Full last layer algorithms for advanced speedcubing.', live: true, img: '/image/zb_card.png' },
  { slug: 'oll',  label: 'OLL',  desc: 'Orient the last layer in one step.', live: false },
  { slug: 'pll',  label: 'PLL',  desc: 'Permute the last layer.', live: false },
]

const mega = [
  { slug: 'eo', label: 'EO', desc: 'Edge Orientation', img: '/image/megaminx-eo.png' },
  { slug: 'co', label: 'CO', desc: 'Corner Orientation', img: '/image/megaminx-co.png' },
  { slug: 'ep', label: 'EP', desc: 'Edge Permutation', img: '/image/megaminx-ep.png' },
  { slug: 'cp', label: 'CP', desc: 'Corner Permutation', img: '/image/megaminx-cp.png' },
]

export default function ResourcesPage() {
  const { lang } = useLang()
  const c = content[lang]
  const revealRef = useScrollReveal()

  return (
    <div ref={revealRef}>

      {/* Hero */}
      <section className="pt-32 pb-20">
        <div className="max-w-6xl mx-auto px-6">
          <h1 className="text-4xl md:text-6xl font-bold mb-6 text-neutral-900 dark:text-white">{c.heroTitle}</h1>
          <p className="text-neutral-600 dark:text-neutral-400 max-w-2xl text-lg">{c.heroDesc}</p>
        </div>
      </section>

      {/* Notation (one card per puzzle as more are added) */}
      <section id="notation" className="py-20 bg-neutral-100 dark:bg-neutral-900">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="reveal text-3xl font-semibold mb-10 text-neutral-900 dark:text-white">{c.sectionNotation}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            <Link href="/resources/notation" className="block h-full reveal">
              <div className="h-full bg-white dark:bg-neutral-950 rounded-xl p-6 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500 transition">
                <h3 className="text-xl font-semibold mb-2 text-neutral-900 dark:text-white">{c.notation3x3}</h3>
                <p className="text-neutral-600 dark:text-neutral-400 text-sm">{c.notation3x3Desc}</p>
                <div className="mt-5 flex flex-wrap gap-2" aria-hidden>
                  {['R', "U'", 'Rw', 'M', 'R++', 'f'].map(m => (
                    <span key={m} className="font-mono text-sm px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">{m}</span>
                  ))}
                </div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* 2x2 */}
      <section id="2x2" className="py-20">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="reveal text-3xl font-semibold mb-10 text-neutral-900 dark:text-white">{c.section2x2}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {sets2x2.map((s, i) => (
              <Link key={s.slug} href={`/resources/2x2/${s.slug}`} className="block reveal" style={{ transitionDelay: `${i * 80}ms` }}>
                <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500 transition">
                  <h3 className="text-xl font-semibold mb-2 text-neutral-900 dark:text-white">{s.label}</h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">{s.desc}</p>
                  <img src={s.img} alt={s.label} className="w-full max-w-[180px] h-auto object-contain mx-auto mt-4" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 3x3 */}
      <section id="3x3" className="py-20 bg-neutral-100 dark:bg-neutral-900">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="reveal text-3xl font-semibold mb-10 text-neutral-900 dark:text-white">{c.section3x3}</h2>
          <div className="grid md:grid-cols-3 gap-6">
            {sets3x3.map((s, i) =>
              s.live ? (
                <Link key={s.slug} href={`/resources/3x3/${s.slug}`} className="block h-full reveal" style={{ transitionDelay: `${i * 80}ms` }}>
                  <div className="h-full bg-white dark:bg-neutral-950 rounded-xl p-6 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500 transition">
                    <h3 className="text-xl font-semibold mb-2 text-neutral-900 dark:text-white">{s.label}</h3>
                    <p className="text-neutral-600 dark:text-neutral-400 text-sm">{s.desc}</p>
                    {s.img && (<img src={s.img} alt={s.label} className="w-full max-w-[180px] h-auto object-contain mx-auto mt-4" />)}
                  </div>
                </Link>
              ) : (
                <div
                  key={s.slug}
                  style={{ transitionDelay: `${i * 80}ms` }}
                  className="reveal relative h-full rounded-xl p-6 border border-dashed border-neutral-300 dark:border-neutral-800 bg-white/50 dark:bg-neutral-950/50"
                >
                  <span className="absolute top-4 right-4 px-2 py-1 text-[10px] font-bold uppercase tracking-widest rounded-md border border-purple-200 bg-purple-100 text-purple-700 dark:border-purple-500/30 dark:bg-purple-600/20 dark:text-purple-400">
                    {c.comingSoon}
                  </span>
                  <h3 className="text-xl font-semibold mb-2 text-neutral-500 dark:text-neutral-400">{s.label}</h3>
                  <p className="text-neutral-500 dark:text-neutral-500 text-sm">{s.desc}</p>
                </div>
              )
            )}
          </div>
        </div>
      </section>

      {/* Megaminx */}
      <section id="megaminx" className="py-20">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="reveal text-3xl font-semibold mb-10 text-neutral-900 dark:text-white">{c.sectionMega}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
            {mega.map((s, i) => (
              <Link key={s.slug} href={`/resources/megaminx/4lll#${s.slug}`} className="block reveal" style={{ transitionDelay: `${i * 80}ms` }}>
                <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500 transition">
                  <h3 className="text-xl font-semibold mb-2 text-neutral-900 dark:text-white">{s.label}</h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">{s.desc}</p>
                  <img src={s.img} alt={s.label} className="w-full max-w-[180px] h-auto object-contain mx-auto mt-4" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
