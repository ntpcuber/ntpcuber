'use client'

// A compact move pad for the notation page: pick a group, pick how to turn
// (clockwise, prime, double…), then tap a move. Each button shows the exact
// move it plays, e.g. "R'" when prime is picked. Small enough to sit under the
// cube on a phone without scrolling. Each puzzle passes its own groups; give
// the pad a new `key` when the groups change.

import { useState } from 'react'
import { useLang } from '@/context/LanguageContext'

/** What is added after the letter: nothing, ', 2 or 2'. */
export type PadTurn = '' | "'" | '2' | "2'"

export interface PadGroup {
  id: string
  label: { en: string; th: string }
  /** The moves before a turn is added, e.g. ['U', 'D', 'R'] or ['R++', 'R--']. */
  moves: string[]
  /** Turn choices for this group; leave out when the moves are complete as written. */
  turns?: PadTurn[]
  /** Show the "Write as Rw / r" switch: Rw-style moves can also be written in lowercase. */
  wideSwitch?: boolean
  /** Added in front of every move this group sends, e.g. "rs:" for Rubikskewb (not shown on the buttons). */
  prefix?: string
}

const text = {
  en: {
    turn: 'Turn',
    turns: { '': 'Clockwise', "'": "Prime  '", '2': 'Double  2', "2'": "Double  2'" } as Record<PadTurn, string>,
    writeAs: 'Write as',
    groupLabel: 'Move group',
    movesLabel: 'Moves',
  },
  th: {
    turn: 'การหมุน',
    turns: { '': 'ตามเข็ม', "'": "ทวนเข็ม  '", '2': 'สองรอบ  2', "2'": "สองรอบ  2'" } as Record<PadTurn, string>,
    writeAs: 'เขียนแบบ',
    groupLabel: 'กลุ่มท่าหมุน',
    movesLabel: 'ท่าหมุน',
  },
}

// Shared look for the segmented controls (group, turn, write-as).
const segBase = 'flex-1 min-h-11 px-2 rounded-lg text-sm font-medium transition'
const segOn = 'bg-indigo-600 text-white shadow-sm'
const segOff = 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
const segWrap = 'flex gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800/70'

const COLS: Record<number, string> = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 6: 'grid-cols-6' }

export default function MovePad({ groups, onMove }: { groups: PadGroup[]; onMove: (move: string) => void }) {
  const { lang } = useLang()
  const c = text[lang]
  const [groupId, setGroupId] = useState(groups[0].id)
  const [turn, setTurn] = useState<PadTurn>('')
  const [lowercase, setLowercase] = useState(false)

  const group = groups.find(g => g.id === groupId) ?? groups[0]
  // A turn picked in one group may not exist in another (e.g. 2 on Skewb).
  const activeTurn: PadTurn = group.turns?.includes(turn) ? turn : ''
  const moves = group.moves
    .map(m => (group.wideSwitch && lowercase ? m.replace(/^([URFDLB])w$/, (_, f: string) => f.toLowerCase()) : m))
    .map(m => m + (group.turns ? activeTurn : ''))

  return (
    <div className="space-y-3">
      {groups.length > 1 && (
        <div className={segWrap} role="group" aria-label={c.groupLabel}>
          {groups.map(g => (
            <button key={g.id} type="button" aria-pressed={group.id === g.id} onClick={() => setGroupId(g.id)}
              className={`${segBase} ${group.id === g.id ? segOn : segOff}`}>
              {g.label[lang]}
            </button>
          ))}
        </div>
      )}

      <div className={`grid gap-2 ${COLS[moves.length] ?? 'grid-cols-3'}`} role="group" aria-label={c.movesLabel}>
        {moves.map(m => (
          <button key={m} type="button" onClick={() => onMove((group.prefix ?? '') + m)}
            className="min-h-12 rounded-xl font-mono text-lg font-semibold bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white hover:border-indigo-500 active:scale-95 transition">
            {m}
          </button>
        ))}
      </div>

      {group.turns && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 mb-1.5">{c.turn}</p>
          <div className={segWrap} role="group" aria-label={c.turn}>
            {group.turns.map(t => (
              <button key={t || 'cw'} type="button" aria-pressed={activeTurn === t} onClick={() => setTurn(t)}
                className={`${segBase} whitespace-pre ${activeTurn === t ? segOn : segOff}`}>
                {c.turns[t]}
              </button>
            ))}
          </div>
        </div>
      )}

      {group.wideSwitch && (
        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 shrink-0">{c.writeAs}</p>
          <div className={`${segWrap} w-40`} role="group" aria-label={c.writeAs}>
            {[false, true].map(low => (
              <button key={String(low)} type="button" aria-pressed={lowercase === low} onClick={() => setLowercase(low)}
                className={`${segBase} min-h-9 font-mono ${lowercase === low ? segOn : segOff}`}>
                {low ? 'r' : 'Rw'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
