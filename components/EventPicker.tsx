'use client'

import { COACHING_EVENTS, eventIconUrl } from '@/lib/coaching/events'

const T = {
  en: { label: 'WCA Event', hint: 'Tap an icon to choose your event.', chosen: 'Selected' },
  th: { label: 'ประเภทการแข่งขัน WCA', hint: 'แตะไอคอนเพื่อเลือกประเภท', chosen: 'ที่เลือก' },
}

/**
 * Event icons in the same style as the time slots. The name shows in a
 * tooltip on hover or keyboard focus, and under the grid once one is picked,
 * so phones (no hover) see it too. Screen readers get the name as the label.
 */
export default function EventPicker({
  value, onChange, lang, invalid = false, title, disabledName, id = 'event',
}: {
  value: string
  onChange: (name: string) => void
  lang: 'en' | 'th'
  invalid?: boolean
  /** Replaces the default heading. */
  title?: string
  /** An event that can't be picked here (already picked in the pack's other list). */
  disabledName?: string
  /** Prefix for element ids, when two pickers are on the page. */
  id?: string
}) {
  const t = T[lang]
  return (
    <div id={`${id}-group`} className={`rounded-2xl ${invalid ? 'ring-2 ring-red-500/60 p-2 -m-2' : ''}`}>
      <p id={`${id}-label`} className="block mb-3 text-lg font-bold text-neutral-900 dark:text-white">{title ?? `🏆 ${t.label}`}</p>
      <div role="group" aria-labelledby={`${id}-label`} className="grid max-w-md grid-cols-7 gap-1.5 sm:gap-2">
        {COACHING_EVENTS.map((ev, i) => {
          // Keep the tooltip inside the card: edge columns line it up with their edge.
          const col = i % 7
          const tipPos = col < 2 ? 'left-0' : col > 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
          const active = ev.name === value
          const icon = `url(${eventIconUrl(ev)})`
          return (
            <button
              key={ev.name}
              type="button"
              aria-pressed={active}
              aria-label={ev.name}
              disabled={ev.name === disabledName}
              onClick={() => onChange(ev.name)}
              className={`disabled:cursor-not-allowed disabled:opacity-25 group relative flex aspect-square items-center justify-center rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-950 ${
                active
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:border-indigo-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'
              }`}
            >
              <span
                aria-hidden="true"
                className="block h-3/5 w-3/5 bg-current"
                style={{
                  maskImage: icon, WebkitMaskImage: icon,
                  maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
                  maskPosition: 'center', WebkitMaskPosition: 'center',
                  maskSize: 'contain', WebkitMaskSize: 'contain',
                }}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute bottom-full ${tipPos} z-10 mb-2 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-white dark:text-neutral-900`}
              >
                {ev.name}
              </span>
            </button>
          )
        })}
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-neutral-600 dark:text-neutral-400">
        {value
          ? <><span className="text-neutral-500">{t.chosen}: </span><span className="font-bold text-neutral-900 dark:text-white">{value}</span></>
          : t.hint}
      </p>
    </div>
  )
}
