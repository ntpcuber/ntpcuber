'use client'

// Draws a puzzle from the shape engine (lib/notation/shapes.ts) on a canvas,
// with its own small 3D projection (no library). Used for the Skewb, and later
// the Megaminx.
//
// Drawing order: every turn splits the puzzle into two convex halves on either
// side of its cut. The half farther from the viewer is drawn first, then the
// flat cut faces, then the nearer half; inside a half, faces turned away are
// skipped. That is exactly right for convex halves, so pieces never overlap
// wrongly while a layer turns.

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import {
  IDENTITY, axisAngle, centroid, cutPolygon, dot, faceNormal, movingMask, mulM, mulV, norm,
  applyShapeTurn, solvedState, sub, type M3, type ShapeMove, type ShapePuzzle, type ShapeState, type V3,
} from '@/lib/notation/shapes'
import type { PuzzleHandle } from './types'

interface Props {
  ref?: React.Ref<PuzzleHandle>
  puzzle: ShapePuzzle
  /** Milliseconds for one move. */
  speed?: number
  /** Letters drawn on the puzzle at fixed places (they don't move with the pieces). */
  labels?: { text: string; at: V3 }[]
  /** Accessible name, in the page's language. */
  label?: string
}

const BODY = '#0a0a0a'
const CUT = '#1c1c1c'
const DEFAULT_VIEW = { pitch: 26, yaw: -38 }

const deg = (d: number) => (d * Math.PI) / 180
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.round(Math.min(255, v * k)))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

function shrink(pts: V3[], k: number): V3[] {
  const c = centroid(pts)
  return pts.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, c[2] + (p[2] - c[2]) * k] as V3)
}

export default function Puzzle3D({ ref, puzzle, speed = 350, labels = [], label }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const state = useRef<ShapeState>(solvedState(puzzle))
  const anim = useRef<{ moving: boolean[]; rot: M3; turn: ShapeMove['turn'] } | null>(null)
  const queue = useRef<{ move: ShapeMove; instant: boolean }[]>([])
  const raf = useRef<number | null>(null)
  const running = useRef(false)
  const speedRef = useRef(speed)
  const viewRef = useRef(DEFAULT_VIEW)
  const labelsRef = useRef(labels)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const [view, setView] = useState(DEFAULT_VIEW)
  const [px, setPx] = useState(0)   // canvas size in CSS pixels; 0 until measured

  useEffect(() => { speedRef.current = speed }, [speed])
  useEffect(() => { labelsRef.current = labels }, [labels])

  // Precomputed per sticker: its tile and the smaller coloured part inside it.
  const geo = useRef(puzzle.stickers.map(s => ({ tile: s.pts, inner: shrink(s.pts, 0.84), normal: faceNormal(s.pts) })))
  const radius = useRef(Math.max(...puzzle.shell.flat().map(norm)))

  function draw() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, w)

    const { pitch, yaw } = viewRef.current
    const V = mulM(axisAngle([1, 0, 0], deg(pitch)), axisAngle([0, 1, 0], deg(yaw)))
    const R = radius.current
    const D = R * 6                          // camera distance
    const s = (0.42 * w) / R
    const cam: V3 = [0, 0, D]
    const light: V3 = (() => { const l: V3 = [0.35, 0.6, 1]; const n = norm(l); return [l[0] / n, l[1] / n, l[2] / n] })()

    const project = (p: V3): [number, number] => {
      const k = D / (D - p[2])
      return [w / 2 + p[0] * s * k, w / 2 - p[1] * s * k]
    }
    const visible = (pts: V3[], n: V3) => dot(n, sub(cam, pts[0])) > 0
    const poly = (pts: V3[], fill: string) => {
      ctx.beginPath()
      pts.forEach((p, i) => { const [x, y] = project(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.strokeStyle = fill
      ctx.lineJoin = 'round'
      ctx.lineWidth = Math.max(1, w / 400)
      ctx.fill()
      ctx.stroke()
    }

    const a = anim.current
    const toView = (m: M3) => mulM(V, m)
    const drawStickers = (pick: (i: number) => boolean) => {
      puzzle.stickers.forEach((st, i) => {
        if (!pick(i)) return
        const m = toView(a?.moving[i] ? mulM(a.rot, state.current[i]) : state.current[i])
        const g = geo.current[i]
        const n = mulV(m, g.normal)
        const tile = g.tile.map(p => mulV(m, p))
        if (!visible(tile, n)) return
        poly(tile, BODY)
        poly(g.inner.map(p => mulV(m, p)), shade(puzzle.palette[st.color], 0.72 + 0.32 * Math.max(0, dot(n, light))))
      })
    }

    if (!a) {
      drawStickers(() => true)
    } else {
      // Two halves: the turning one and the rest, split by the cut plane.
      const { axis, depth } = a.turn
      const camWorld = mulV([V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]], cam)   // Vᵀ·cam
      const camOnMovingSide = dot(camWorld, axis) > depth
      const cut = Number.isFinite(depth) ? cutPolygon(puzzle, axis, depth) : []
      const drawCut = (rot: M3, facing: number) => {
        if (!cut.length) return
        const m = toView(rot)
        const pts = cut.map(p => mulV(m, p))
        const n = mulV(m, [axis[0] * facing, axis[1] * facing, axis[2] * facing])
        if (visible(pts, n)) poly(pts, CUT)
      }
      const still = (i: number) => !a.moving[i]
      const turning = (i: number) => a.moving[i]
      if (camOnMovingSide) {
        drawStickers(still); drawCut(IDENTITY, 1); drawCut(a.rot, -1); drawStickers(turning)
      } else {
        drawStickers(turning); drawCut(a.rot, -1); drawCut(IDENTITY, 1); drawStickers(still)
      }
    }

    // Face letters, fixed in place; hidden while a layer turns so pieces never pass under them.
    if (!a) {
      const size = Math.round(w * 0.055)
      ctx.font = `700 ${size}px Inter, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const l of labelsRef.current) {
        const p = mulV(V, l.at)
        const n = mulV(V, [l.at[0] / norm(l.at), l.at[1] / norm(l.at), l.at[2] / norm(l.at)])
        if (!visible([p], n)) continue
        const [x, y] = project(p)
        const box = size * 1.25
        const boxW = Math.max(box, ctx.measureText(l.text).width + size * 0.6)   // wider for two letters (BR)
        ctx.fillStyle = 'rgba(23,23,23,0.78)'
        ctx.beginPath()
        ctx.roundRect(x - boxW / 2, y - box / 2, boxW, box, box * 0.22)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText(l.text, x, y + 1)
      }
    }
  }

  function next() {
    const item = queue.current.shift()
    if (!item) { running.current = false; anim.current = null; draw(); return }
    running.current = true
    const { turn } = item.move
    const moving = movingMask(puzzle, state.current, turn)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Longer turns take a little longer (a 120° Skewb turn, a 144° Megaminx turn).
    const duration = reduced || item.instant ? 0 : speedRef.current * Math.min(1.5, Math.max(1, Math.abs(turn.angle) / (Math.PI / 2)))
    const start = performance.now()
    const frame = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration)
      if (t < 1) {
        anim.current = { moving, turn, rot: axisAngle(turn.axis, turn.angle * ease(t)) }
        draw()
        raf.current = requestAnimationFrame(frame)
      } else {
        state.current = applyShapeTurn(puzzle, state.current, turn)
        anim.current = null
        raf.current = null
        next()
      }
    }
    raf.current = requestAnimationFrame(frame)
  }

  useImperativeHandle(ref, () => ({
    play(text, instant = false) {
      const move = puzzle.parseMove(text)
      if (!move) return null
      queue.current.push({ move, instant })
      if (!running.current) next()
      return move.text
    },
    reset() {
      if (raf.current !== null) cancelAnimationFrame(raf.current)
      raf.current = null
      queue.current = []
      running.current = false
      anim.current = null
      state.current = solvedState(puzzle)
      draw()
    },
  }))

  // The canvas follows the box width; drawn at the screen's pixel density.
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => setPx(box.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !px) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const target = Math.round(px * dpr)
    // Setting the size clears the canvas, so only do it when it changes.
    if (canvas.width !== target) { canvas.width = target; canvas.height = target }
    viewRef.current = view
    if (!running.current) draw()
  })

  useEffect(() => () => { if (raf.current !== null) cancelAnimationFrame(raf.current) }, [])

  function onPointerDown(e: React.PointerEvent) {
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    drag.current = { ...d, x: e.clientX, y: e.clientY }
    setView(v => ({ pitch: Math.max(-85, Math.min(85, v.pitch + dy * 0.5)), yaw: v.yaw + dx * 0.5 }))
  }
  function onPointerUp(e: React.PointerEvent) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={label}
      className="relative w-full aspect-square touch-none select-none cursor-grab active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => setView(DEFAULT_VIEW)}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  )
}
