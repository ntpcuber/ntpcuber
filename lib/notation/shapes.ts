// lib/notation/shapes.ts
// A move engine for puzzles that aren't made of little cubes (Skewb, Megaminx).
// Each sticker is a flat polygon in 3D. A turn picks every sticker on one side
// of a cutting plane and rotates it about the plane's normal. Pure helpers with
// no imports, so the unit tests (`npm test`) can run them.
//
// Coordinates: x points to R, y points to U, z points to F (as in cube3.ts).
// Angles follow the right-hand rule about the turn axis: a negative angle is
// clockwise when seen from the tip of the axis, looking back at the puzzle.

export type V3 = [number, number, number]
/** 3x3 rotation matrix, rows first. */
export type M3 = number[]

export interface StickerDef {
  /** Corners of the sticker's whole tile, in order around it. */
  pts: V3[]
  /** Colour key, e.g. the face it belongs to when solved. */
  color: string
}

/** A turn: every sticker whose centre has dot(centre, axis) > depth turns by `angle`. */
export interface ShapeTurn {
  axis: V3          // unit vector
  depth: number
  angle: number     // radians
}

export interface ShapeMove {
  /** The move as written, e.g. "R'", "f", "x2", "R++". */
  text: string
  turn: ShapeTurn
}

export interface ShapePuzzle {
  stickers: StickerDef[]
  /** The outer faces of the solid puzzle (convex), used to draw the cut while a layer turns. */
  shell: V3[][]
  /** Reads one move token, or null if the puzzle has no such move. */
  parseMove: (token: string) => ShapeMove | null
  /** Colour keys to CSS colours. */
  palette: Record<string, string>
}

/** Rotation of every sticker from where it started. */
export type ShapeState = M3[]

// ─── Vector helpers ─────────────────────────────────────────────────────────

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const unit = (a: V3): V3 => scale(a, 1 / norm(a))

export function centroid(pts: V3[]): V3 {
  return scale(pts.reduce(add, [0, 0, 0] as V3), 1 / pts.length)
}

/** Outward normal of a flat polygon on a convex solid around the origin. */
export function faceNormal(pts: V3[]): V3 {
  const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
  return dot(n, centroid(pts)) < 0 ? scale(n, -1) : n
}

export const IDENTITY: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

/** Rotation about a unit axis by an angle (Rodrigues' formula). */
export function axisAngle(axis: V3, angle: number): M3 {
  const [x, y, z] = axis
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ]
}

export function mulM(a: M3, b: M3): M3 {
  const r: M3 = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j])
  }
  return r
}

export function mulV(m: M3, v: V3): V3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ]
}

// ─── State ──────────────────────────────────────────────────────────────────

export function solvedState(p: ShapePuzzle): ShapeState {
  return p.stickers.map(() => IDENTITY)
}

/** Which stickers a turn moves, in the current state. */
export function movingMask(p: ShapePuzzle, state: ShapeState, turn: ShapeTurn): boolean[] {
  return p.stickers.map((s, i) => dot(mulV(state[i], centroid(s.pts)), turn.axis) > turn.depth)
}

export function applyShapeTurn(p: ShapePuzzle, state: ShapeState, turn: ShapeTurn): ShapeState {
  const r = axisAngle(turn.axis, turn.angle)
  const moving = movingMask(p, state, turn)
  return state.map((m, i) => (moving[i] ? mulM(r, m) : m))
}

/** Applies a sequence like "R U' x". Throws on a token the puzzle doesn't know. */
export function applyShapeAlg(p: ShapePuzzle, state: ShapeState, alg: string): ShapeState {
  for (const token of alg.trim().split(/\s+/).filter(Boolean)) {
    const mv = p.parseMove(token)
    if (!mv) throw new Error(`Unknown move: ${token}`)
    state = applyShapeTurn(p, state, mv.turn)
  }
  return state
}

/** Where a sticker's centre is now, and which way it faces. */
export function stickerPlace(p: ShapePuzzle, state: ShapeState, i: number): { center: V3; normal: V3 } {
  const pts = p.stickers[i].pts
  return { center: mulV(state[i], centroid(pts)), normal: mulV(state[i], faceNormal(pts)) }
}

const key = (v: V3) => v.map(x => Math.round(x * 1e4) / 1e4 + 0).join(',')

/** True when every face shows one colour (in any orientation of the whole puzzle). */
export function isShapeSolved(p: ShapePuzzle, state: ShapeState): boolean {
  const byFace = new Map<string, Set<string>>()
  p.stickers.forEach((s, i) => {
    const k = key(stickerPlace(p, state, i).normal)
    if (!byFace.has(k)) byFace.set(k, new Set())
    byFace.get(k)!.add(s.color)
  })
  return [...byFace.values()].every(set => set.size === 1)
}

/** True when every sticker is back where it started. */
export function isShapeHome(state: ShapeState): boolean {
  return state.every(m => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-6))
}

/** The colour key of the sticker whose centre is nearest to a point. */
export function colorAt(p: ShapePuzzle, state: ShapeState, point: V3): string {
  let best = 0, bestD = Infinity
  p.stickers.forEach((_, i) => {
    const d = norm(sub(stickerPlace(p, state, i).center, point))
    if (d < bestD) { bestD = d; best = i }
  })
  return p.stickers[best].color
}

// ─── The cut, for drawing a turning layer ───────────────────────────────────

/**
 * The polygon where the plane dot(x, axis) = depth cuts the solid shell:
 * the flat face you see between two layers while one of them turns.
 */
export function cutPolygon(p: ShapePuzzle, axis: V3, depth: number): V3[] {
  const pts: V3[] = []
  for (const face of p.shell) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i], b = face[(i + 1) % face.length]
      const da = dot(a, axis) - depth, db = dot(b, axis) - depth
      if ((da < 0) !== (db < 0)) pts.push(add(a, scale(sub(b, a), da / (da - db))))
    }
  }
  // Each crossing edge is shared by two faces, so points come in near-duplicates.
  const unique: V3[] = []
  for (const q of pts) if (!unique.some(u => norm(sub(u, q)) < 1e-6)) unique.push(q)
  if (unique.length < 3) return []
  const c = centroid(unique)
  const u = unit(sub(unique[0], c))
  const w = cross(axis, u)
  return unique.sort((a, b) => {
    const pa = sub(a, c), pb = sub(b, c)
    return Math.atan2(dot(pa, w), dot(pa, u)) - Math.atan2(dot(pb, w), dot(pb, u))
  })
}
