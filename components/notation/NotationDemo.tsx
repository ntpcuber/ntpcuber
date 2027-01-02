'use client'

// A 3x3 that plays moves by itself, with the letter of each move beside it.
// It is a picture for the card on /resources: it can't be dragged, so the whole
// card stays one link and phones can scroll past it.

import { useEffect, useRef, useState } from 'react'
import Cube3D from './Cube3D'
import type { PuzzleHandle } from './types'

// The second half undoes the first, so the cube is solved each time it loops.
const MOVES = ['R', 'U2', "F'", 'Rw', 'M', "M'", "Rw'", 'F', 'U2', "R'"]
const TURN_MS = 800
const PAUSE_MS = 700

export default function NotationDemo() {
  const boxRef = useRef<HTMLDivElement>(null)
  const cubeRef = useRef<PuzzleHandle>(null)
  const onMoveEnd = useRef<() => void>(() => {})
  const index = useRef(0)
  const [move, setMove] = useState(MOVES[0])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return

    // Reduced motion: a still picture of the first move, already turned.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cubeRef.current?.reset()
      cubeRef.current?.play(MOVES[0], true)
      return
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    let visible = false
    let turning = false

    function schedule() {
      clearTimeout(timer)
      if (visible && !turning) timer = setTimeout(step, PAUSE_MS)
    }
    function step() {
      const m = MOVES[index.current]
      index.current = (index.current + 1) % MOVES.length
      turning = true
      setMove(m)
      cubeRef.current?.play(m)
    }
    onMoveEnd.current = () => {
      turning = false
      schedule()
    }

    // Only play while the card is on screen.
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      schedule()
    })
    observer.observe(box)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
      onMoveEnd.current = () => {}
    }
  }, [])

  return (
    <div ref={boxRef} aria-hidden className="pointer-events-none flex items-center justify-center gap-3 md:gap-6">
      <div className="min-w-0 flex-1 max-w-[260px]">
        <Cube3D ref={cubeRef} speed={TURN_MS} showLabels={false} onMoveEnd={() => onMoveEnd.current()} />
      </div>
      {/* Fixed width, so the cube doesn't shift when the letters change. */}
      <div className="w-[1.8em] shrink-0 text-5xl md:text-7xl font-bold leading-none text-neutral-900 dark:text-white">{move}</div>
    </div>
  )
}
