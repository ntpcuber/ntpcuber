'use client'

// A 3x3 cube drawn with CSS 3D (no library). It shows moves from the engine in
// lib/notation/cube3.ts: each turn spins the pieces in its layers, then the
// engine's new state is drawn. Drag the cube to look around it.
//
// Pieces are moved with style.transform directly (not React state), so a
// re-render, such as while dragging, never interrupts a turn.

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import {
  applyTurn, cubeSize, homeStickers, inTurn, parseMove, solvedCube,
  type Axis, type Cube, type CubeSize, type Face, type Move,
} from '@/lib/notation/cube3'
import type { PuzzleHandle } from './types'

/** The cube takes moves as text, like every puzzle on the notation page. */
export type Cube3DHandle = PuzzleHandle

interface Props {
  ref?: Ref<Cube3DHandle>
  /** Milliseconds for a quarter turn (a double turn takes 1.5×). */
  speed?: number
  /** Show the face letters U, F, R, … on the cube. */
  showLabels?: boolean
  /** Called when a move has finished turning. */
  onMoveEnd?: (move: Move) => void
  /** Accessible name for the cube, in the page's language. */
  label?: string
  /** 3 for a 3x3 (default), 2 for a 2x2. Give the component a new `key` to change it. */
  size?: CubeSize
}

// Sticker colours in the WCA scheme, a little softer than pure colours.
const STICKER: Record<Face, string> = {
  U: '#f5f5f5', D: '#facc15', F: '#16a34a', B: '#2563eb', R: '#dc2626', L: '#f97316',
}
const BODY = '#0a0a0a'
const FACES: Face[] = ['U', 'D', 'R', 'L', 'F', 'B']

// Where each face of a piece sits, before moving it out by half a piece.
// CSS has y pointing down, so U is rotateX(90deg).
const FACE_TURN: Record<Face, string> = {
  F: '', B: 'rotateY(180deg)', R: 'rotateY(90deg)', L: 'rotateY(-90deg)',
  U: 'rotateX(90deg)', D: 'rotateX(-90deg)',
}

const DEFAULT_VIEW = { x: -28, y: -36 }

type M3 = number[]

/** Rotation about an axis by any angle (radians), right-hand rule, engine coordinates. */
function axisRotation(axis: Axis, a: number): M3 {
  const c = Math.cos(a), s = Math.sin(a)
  switch (axis) {
    case 'x': return [1, 0, 0, 0, c, -s, 0, s, c]
    case 'y': return [c, 0, s, 0, 1, 0, -s, 0, c]
    case 'z': return [c, -s, 0, s, c, 0, 0, 0, 1]
  }
}

function mul(a: M3, b: M3): M3 {
  const r: M3 = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j])
  }
  return r
}

function mulV(m: M3, v: number[]): number[] {
  return [0, 1, 2].map(i => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2])
}

/**
 * CSS matrix3d for a piece. The engine has y up, CSS has y down, so the
 * rotation is flipped on y (P·R·P with P = diag(1, -1, 1)). matrix3d is column first.
 */
function cssMatrix(rot: M3, pos: number[], size: number): string {
  const p = [1, -1, 1]
  const v: number[] = []
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) v.push(p[i] * rot[i * 3 + j] * p[j])
    v.push(0)
  }
  v.push(pos[0] * size, -pos[1] * size, pos[2] * size, 1)
  return `matrix3d(${v.map(n => +n.toFixed(6)).join(',')})`
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

export default function Cube3D({ ref, speed = 350, showLabels = true, onMoveEnd, label, size: puzzleSize = 3 }: Props) {
  const faceDist = puzzleSize / 2   // distance from the centre to a face, in pieces
  const boxRef = useRef<HTMLDivElement>(null)
  const pieceEls = useRef<(HTMLDivElement | null)[]>([])
  const labelsRef = useRef<HTMLDivElement>(null)
  const cube = useRef<Cube>(solvedCube(puzzleSize))
  const queue = useRef<{ move: Move; instant: boolean }[]>([])
  const raf = useRef<number | null>(null)
  const running = useRef(false)
  const sizeRef = useRef(0)
  const speedRef = useRef(speed)
  const onEndRef = useRef(onMoveEnd)

  const [size, setSize] = useState(0)      // px per piece; 0 until measured
  const [view, setView] = useState(DEFAULT_VIEW)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)

  useEffect(() => { speedRef.current = speed }, [speed])
  useEffect(() => { onEndRef.current = onMoveEnd }, [onMoveEnd])

  // Piece size follows the box width, so the cube fits any screen.
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => setSize(Math.round(box.clientWidth / (1.8 * puzzleSize)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [puzzleSize])

  // Draws every piece; pieces in `moving` are turned by the extra rotation `q`.
  function paint(moving?: boolean[], q?: M3) {
    // Pieces sit one unit apart on a 3x3 (-1, 0, 1) but two apart on a 2x2 (-1, 1).
    const step = cubeSize(cube.current) === 3 ? 1 : 0.5
    const s = sizeRef.current
    cube.current.forEach((c, i) => {
      const el = pieceEls.current[i]
      if (!el) return
      const turned = moving?.[i] && q
      el.style.transform = cssMatrix(turned ? mul(q, c.rot) : c.rot, turned ? mulV(q, c.pos) : c.pos, s * step)
    })
  }

  // Face letters would be cut by pieces sweeping past them in slice moves and
  // rotations, so they fade out while a middle layer turns. Each letter fades on
  // its own: opacity below 1 on a 3D container would flatten everything in it.
  function setLabelsFaded(faded: boolean) {
    labelsRef.current?.querySelectorAll<HTMLElement>('[data-face-label]').forEach(el => {
      el.style.opacity = faded ? '0' : '1'
    })
  }

  function next() {
    const item = queue.current.shift()
    if (!item) {
      running.current = false
      setLabelsFaded(false)
      return
    }
    const { move } = item
    running.current = true
    const { turn } = move
    const moving = cube.current.map(c => inTurn(c, turn))
    setLabelsFaded(turn.layers.includes(0))
    const angle = (turn.quarter * Math.PI) / 2
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reduced || item.instant ? 0 : speedRef.current * (Math.abs(turn.quarter) === 2 ? 1.5 : 1)
    const start = performance.now()

    const frame = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration)
      if (t < 1) {
        paint(moving, axisRotation(turn.axis, angle * ease(t)))
        raf.current = requestAnimationFrame(frame)
      } else {
        cube.current = applyTurn(cube.current, turn)
        paint()
        raf.current = null
        onEndRef.current?.(move)
        next()
      }
    }
    raf.current = requestAnimationFrame(frame)
  }

  useImperativeHandle(ref, () => ({
    play(text, instant = false) {
      const move = parseMove(text)
      if (!move) return null
      // A 2x2 has no middle layer: no slice moves (M, E, S) and no wide turns.
      const { layers } = move.turn
      if (puzzleSize === 2 && layers.length < 3 && layers.includes(0)) return null
      queue.current.push({ move, instant })
      if (!running.current) next()
      return move.text
    },
    reset() {
      if (raf.current !== null) cancelAnimationFrame(raf.current)
      raf.current = null
      queue.current = []
      running.current = false
      cube.current = solvedCube(puzzleSize)
      setLabelsFaded(false)
      paint()
    },
  }))

  // Redraw at the new size. A turn in progress picks the size up on its next frame.
  useLayoutEffect(() => {
    sizeRef.current = size
    if (!running.current) paint()
  }, [size])

  useEffect(() => () => { if (raf.current !== null) cancelAnimationFrame(raf.current) }, [])

  // ─── Dragging to look around ──────────────────────────────────────────────
  function onPointerDown(e: React.PointerEvent) {
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    drag.current = { ...d, x: e.clientX, y: e.clientY }
    setView(v => ({ x: Math.max(-85, Math.min(85, v.x - dy * 0.5)), y: v.y + dx * 0.5 }))
  }
  function onPointerUp(e: React.PointerEvent) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }

  const s = size
  const half = s / 2
  const labelSize = Math.round(s * 0.5)
  const solved = solvedCube(puzzleSize)

  return (
    <div className="w-full">
      <div
        ref={boxRef}
        role="img"
        aria-label={label}
        className="relative w-full aspect-square touch-none select-none cursor-grab active:cursor-grabbing"
        style={{ perspective: `${s * 12}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => setView(DEFAULT_VIEW)}
      >
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${view.x}deg) rotateY(${view.y}deg)`,
            // Hidden until measured. Not opacity: that would flatten the 3D scene.
            visibility: s ? 'visible' : 'hidden',
          }}
        >
          {solved.map((piece, i) => {
            const stickers = homeStickers(piece.home)
            return (
              <div
                key={piece.home.join(',')}
                ref={el => { pieceEls.current[i] = el }}
                className="absolute"
                style={{ transformStyle: 'preserve-3d' }}
              >
                {FACES.map(f => (
                  <div
                    key={f}
                    className="absolute"
                    style={{
                      width: s, height: s, left: -half, top: -half,
                      background: BODY,
                      transform: `${FACE_TURN[f]} translateZ(${half}px)`,
                      backfaceVisibility: 'hidden',
                    }}
                  >
                    {stickers.includes(f) && (
                      <div
                        className="absolute"
                        style={{
                          inset: Math.max(2, s * 0.06),
                          borderRadius: s * 0.14,
                          background: STICKER[f],
                          boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)',
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )
          })}

          {/* Face letters stay with the position (the front is always F), not with the pieces. */}
          <div
            ref={labelsRef}
            className="absolute"
            style={{ transformStyle: 'preserve-3d', display: showLabels ? undefined : 'none' }}
            aria-hidden
          >
            {FACES.map(f => (
              <div
                key={f}
                data-face-label
                className="absolute grid place-items-center rounded-md bg-neutral-900/75 text-white font-bold transition-opacity duration-150"
                style={{
                  width: labelSize, height: labelSize, left: -labelSize / 2, top: -labelSize / 2,
                  fontSize: labelSize * 0.6,
                  transform: `${FACE_TURN[f]} translateZ(${s * faceDist + 1}px)`,
                  backfaceVisibility: 'hidden',
                }}
              >
                {f}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
