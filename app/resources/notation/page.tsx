'use client'

// Notation page for several puzzles: event tabs, a 3D puzzle, a move pad, a
// one-line explanation of the last move, and a short guide below.
// The event is in the address (?event=222) so it can be shared; ?setup=R%20U
// starts from a position. The 3x3 version is prerendered, so search engines
// and the first paint get the full page; the chosen event takes over once the
// page runs in the browser.

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Cube3D from '@/components/notation/Cube3D'
import Puzzle3D from '@/components/notation/Puzzle3D'
import MovePad from '@/components/notation/MovePad'
import type { PuzzleHandle } from '@/components/notation/types'
import { RUBIKSKEWB_PREFIX, SKEWB } from '@/lib/notation/skewb'
import { MEGAMINX, MEGAMINX_FACE_DIST, MEGAMINX_FACE_NORMAL } from '@/lib/notation/megaminx'
import type { V3 } from '@/lib/notation/shapes'
import { useLang } from '@/context/LanguageContext'
import { EVENTS, PAD_GROUPS, content, explain, explainMinx, explainSkewb, guideFor, isEventId, type EventId } from './content'

// The one-line explanation for each puzzle's moves.
const EXPLAIN: Record<EventId, (move: string, lang: 'en' | 'th') => string> = {
  '333': explain, '222': explain, skewb: explainSkewb, minx: explainMinx,
}

// Face letters on the Megaminx face centres around the top.
const MINX_LABELS: { text: string; at: V3 }[] = ['U', 'F', 'R', 'L', 'BR', 'BL'].map(f => ({
  text: f,
  at: MEGAMINX_FACE_NORMAL[f].map(v => v * MEGAMINX_FACE_DIST * 1.001) as V3,
}))

/** The move that undoes a move, written as text: R ↔ R', R2 ↔ R2', R++ ↔ R--. */
// Rubikskewb moves carry a prefix (rs:R) so they aren't read as WCA moves;
// the page shows them without it.
const isRubikskewb = (move: string) => move.startsWith(RUBIKSKEWB_PREFIX)
const moveLabel = (move: string) => (isRubikskewb(move) ? move.slice(RUBIKSKEWB_PREFIX.length) : move)

function invertText(move: string): string {
  if (move.endsWith('++')) return move.slice(0, -2) + '--'
  if (move.endsWith('--')) return move.slice(0, -2) + '++'
  return move.endsWith("'") ? move.slice(0, -1) : move + "'"
}

// Face letters on the Skewb centres, fixed in place like on the cube.
const SKEWB_LABELS: { text: string; at: V3 }[] = [
  { text: 'U', at: [0, 1.001, 0] }, { text: 'F', at: [0, 0, 1.001] }, { text: 'R', at: [1.001, 0, 0] },
  { text: 'D', at: [0, -1.001, 0] }, { text: 'B', at: [0, 0, -1.001] }, { text: 'L', at: [-1.001, 0, 0] },
]

// Milliseconds per quarter turn.
const SPEEDS = { slow: 700, normal: 350, fast: 170 } as const
type Speed = keyof typeof SPEEDS

const DEFAULT_EVENT: EventId = '333'

export default function NotationPage() {
  return (
    <Suspense fallback={<NotationBody event={DEFAULT_EVENT} />}>
      <NotationFromAddress />
    </Suspense>
  )
}

function NotationFromAddress() {
  const e = useSearchParams().get('event')
  const event = isEventId(e) && EVENTS.find(x => x.id === e)?.ready ? e : DEFAULT_EVENT
  // A new key starts each event fresh: solved puzzle, empty history.
  return <NotationBody key={event} event={event} />
}

function NotationBody({ event }: { event: EventId }) {
  const { lang } = useLang()
  const router = useRouter()
  const c = content[lang]
  const cubeRef = useRef<PuzzleHandle>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [played, setPlayed] = useState<string[]>([])
  // The move the cube last turned, shown with its explanation. After Undo this
  // is the reverse move (undoing R shows R'), so the text matches the cube.
  const [last, setLast] = useState<string | null>(null)
  const [speed, setSpeed] = useState<Speed>('normal')
  const groups = PAD_GROUPS[event] ?? PAD_GROUPS[DEFAULT_EVENT]!
  const sections = guideFor(event, lang)

  useEffect(() => {
    const setup = new URLSearchParams(window.location.search).get('setup')
    if (!setup) return
    for (const token of setup.replace(/[[\]()]/g, ' ').split(/\s+/).filter(Boolean)) cubeRef.current?.play(token, true)
  }, [])

  function pickEvent(id: EventId) {
    if (id === event) return
    router.replace(id === DEFAULT_EVENT ? '/resources/notation' : `/resources/notation?event=${id}`, { scroll: false })
  }

  function play(text: string) {
    const written = cubeRef.current?.play(text)
    if (!written) return
    setPlayed(p => [...p, written])
    setLast(written)
  }

  function undo() {
    const prev = played.at(-1)
    if (!prev) return
    const back = cubeRef.current?.play(invertText(prev))
    if (!back) return
    setPlayed(p => p.slice(0, -1))
    setLast(back)
  }

  function reset() {
    cubeRef.current?.reset()
    setPlayed([])
    setLast(null)
  }

  // "Try it" buttons sit below the cube. If the cube is off screen, bring it
  // into view first, then play, so the move is never missed.
  function tryMove(text: string) {
    const card = cardRef.current
    if (!card) return
    const r = card.getBoundingClientRect()
    const visible = r.top >= 0 && r.top < window.innerHeight * 0.5
    if (visible) { play(text); return }
    card.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => play(text), 450)
  }

  return (
    <>
      {/* Hero and event tabs */}
      <section className="pt-24 md:pt-32 pb-6 md:pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h1 className="text-3xl md:text-5xl font-bold mb-3 text-neutral-900 dark:text-white">{c.title}</h1>
          <p className="text-neutral-600 dark:text-neutral-400 max-w-2xl mb-6">{c.desc}</p>

          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label={c.eventLabel}>
            {EVENTS.map(e => {
              const on = e.id === event
              return (
                <button
                  key={e.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  disabled={!e.ready}
                  onClick={() => pickEvent(e.id)}
                  className={`shrink-0 inline-flex items-center gap-2 min-h-11 px-4 rounded-xl text-sm font-semibold border transition ${on
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                    : e.ready
                      ? 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-indigo-500'
                      : 'border-dashed border-neutral-300 dark:border-neutral-800 text-neutral-400 dark:text-neutral-600 cursor-not-allowed'}`}
                >
                  {e.name}
                  {!e.ready && (
                    <span className="text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 dark:bg-purple-600/20 dark:text-purple-400">
                      {c.soon}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Puzzle and move pad */}
      <section className="pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div
            ref={cardRef}
            className="scroll-mt-20 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-3 sm:p-6 md:grid md:grid-cols-2 md:gap-10 md:items-center"
          >
            <div>
              <div className="max-w-[300px] sm:max-w-[340px] md:max-w-[420px] mx-auto">
                {event === 'skewb' ? (
                  <Puzzle3D ref={cubeRef} puzzle={SKEWB} labels={SKEWB_LABELS} label={c.cube} speed={SPEEDS[speed]} />
                ) : event === 'minx' ? (
                  <Puzzle3D ref={cubeRef} puzzle={MEGAMINX} labels={MINX_LABELS} label={c.cube} speed={SPEEDS[speed]} />
                ) : (
                  <Cube3D ref={cubeRef} label={c.cube} speed={SPEEDS[speed]} size={event === '222' ? 2 : 3} />
                )}
              </div>
              <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400 font-mono truncate">
                {c.played}: {played.length > 10 ? '… ' : ''}
                {played.length === 0 ? '–' : played.slice(-10).map((m, i) => (
                  <span key={i}>{i > 0 && ' '}{moveLabel(m)}{isRubikskewb(m) && <sub className="text-[9px] text-indigo-500">rs</sub>}</span>
                ))}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                <div className="flex gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800/70" role="group" aria-label={c.speed}>
                  {(Object.keys(SPEEDS) as Speed[]).map(s => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={speed === s}
                      onClick={() => setSpeed(s)}
                      className={`min-h-9 px-3 rounded-lg text-sm font-medium transition ${speed === s
                        ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-sm'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                    >
                      {c.speeds[s]}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={undo}
                    disabled={played.length === 0}
                    className="min-h-9 text-sm px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-indigo-500 disabled:opacity-40 disabled:hover:border-neutral-300 dark:disabled:hover:border-neutral-700"
                  >
                    {c.undo}
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="min-h-9 text-sm px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-indigo-500"
                  >
                    {c.reset}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3 md:mt-0 space-y-4">
              {/* What the last move means */}
              <div
                aria-live="polite"
                className="flex items-center gap-4 min-h-[4.5rem] rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 px-4 py-3"
              >
                {last ? (
                  <>
                    <span className="shrink-0 min-w-12 text-center">
                      <span className="block font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">{moveLabel(last)}</span>
                      {isRubikskewb(last) && <span className="block text-[10px] font-semibold uppercase tracking-wide text-indigo-500/80">Rubikskewb</span>}
                    </span>
                    <p className="text-sm leading-snug text-neutral-700 dark:text-neutral-300">{EXPLAIN[event](last, lang)}</p>
                  </>
                ) : (
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">{c.tapHint}</p>
                )}
              </div>

              <MovePad key={event} groups={groups} onMove={play} />
            </div>
          </div>
        </div>
      </section>

      {/* Guide */}
      {sections.length > 0 && <section className="py-16 bg-neutral-100 dark:bg-neutral-900/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl md:text-3xl font-semibold mb-8 text-neutral-900 dark:text-white">{c.guideTitle}</h2>
          <div className="grid gap-6 md:grid-cols-2">
            {sections.map((s, i) => (
              <article key={i} className="bg-white dark:bg-neutral-900 rounded-xl p-6 border border-neutral-200 dark:border-neutral-800">
                <h3 className="text-lg font-semibold mb-3 text-neutral-900 dark:text-white">{s.title}</h3>
                <div className="space-y-2 text-neutral-600 dark:text-neutral-400 text-sm leading-relaxed">
                  {s.body.map((p, j) => <p key={j}>{p}</p>)}
                </div>
                {s.tryMoves.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 mr-1">{c.tryLabel}</span>
                    {s.tryMoves.map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => tryMove(m)}
                        className="font-mono text-sm min-w-11 min-h-9 px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white hover:border-indigo-500 active:scale-95 transition"
                      >
                        {moveLabel(m)}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>}
    </>
  )
}
