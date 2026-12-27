'use client'

import EventPicker from './EventPicker'

const T = {
  en: {
    title: '🏆 Events in your pack',
    one: 'One event', oneSub: 'All 4 sessions. Best for fast progress.',
    two: 'Two events', twoSub: 'Switch every week. Best for variety.',
    pick: 'Choose your event', first: 'Event for sessions 1 & 3', second: 'Event for sessions 2 & 4',
  },
  th: {
    title: '🏆 ประเภทที่จะเรียนในแพ็กเกจ',
    one: 'ประเภทเดียว', oneSub: 'เรียนครบทั้ง 4 ครั้ง เหมาะกับการพัฒนาให้เร็ว',
    two: 'สองประเภท', twoSub: 'สลับกันทุกสัปดาห์ เหมาะกับคนที่อยากฝึกหลายประเภท',
    pick: 'เลือกประเภท', first: 'ประเภทสำหรับครั้งที่ 1 และ 3', second: 'ประเภทสำหรับครั้งที่ 2 และ 4',
  },
}

/** Mastery Pack: one event for all 4 sessions, or two that alternate every week. */
export default function PackEvents({
  two, onTwoChange, first, onFirstChange, second, onSecondChange, lang, invalid,
}: {
  two: boolean
  onTwoChange: (two: boolean) => void
  first: string
  onFirstChange: (name: string) => void
  second: string
  onSecondChange: (name: string) => void
  lang: 'en' | 'th'
  invalid: boolean
}) {
  const t = T[lang]
  const options = [
    { value: false, label: t.one, sub: t.oneSub },
    { value: true, label: t.two, sub: t.twoSub },
  ]
  return (
    <div className="space-y-6">
      <div>
        <p id="pack-events-label" className="mb-3 text-lg font-bold text-neutral-900 dark:text-white">{t.title}</p>
        <div role="group" aria-labelledby="pack-events-label" className="grid grid-cols-2 gap-2">
          {options.map(o => (
            <button
              key={o.label}
              type="button"
              aria-pressed={two === o.value}
              onClick={() => onTwoChange(o.value)}
              className={`flex flex-col rounded-xl border px-4 py-3 text-left transition-colors ${
                two === o.value
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-neutral-300 bg-white text-neutral-900 hover:border-indigo-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
              }`}
            >
              <span className="font-bold">{o.label}</span>
              <span className="text-xs opacity-80">{o.sub}</span>
            </button>
          ))}
        </div>
      </div>
      <EventPicker
        value={first} onChange={onFirstChange} lang={lang} invalid={invalid && !first}
        title={two ? t.first : t.pick} disabledName={two ? second : undefined}
      />
      {two && (
        <EventPicker
          id="event2" value={second} onChange={onSecondChange} lang={lang} invalid={invalid && !second}
          title={t.second} disabledName={first}
        />
      )}
    </div>
  )
}
