// lib/notation/megaminx.ts
// The Megaminx for the shape engine (shapes.ts): a dodecahedron with 12
// five-sided faces. Each face has a centre, 5 edge stickers and 5 corner
// stickers; each face layer is cut off by a plane parallel to that face.
//
// Held with U (white) on top and F (green) in front. Around U, going from the
// front to the right: F, R, BR, BL, L.
//
// Two notations are read:
//   - Solving notation (used in algorithms, like the 4LLL sheet on this site):
//     U, F, R, L, BR, BL turn that face 72° (a fifth of a turn) clockwise as
//     seen looking at it; ' turns the other way; 2 turns 144° (2'  the other way).
//     y turns the whole puzzle like U.
//   - WCA scramble notation (Regulation 12d): U and U' turn the top face 72°.
//     R++: hold the L face layer still and turn the rest of the puzzle
//     clockwise twice (two fifths, 144°), the way R turns on a cube (the front
//     goes up). D++: hold the U layer and turn the big D part clockwise twice,
//     the way D turns on a cube (the front goes to the right). R-- and D-- turn
//     the other way. (Confirmed by P'Jashan; the regulation does not name the axis.)
// Pure maths only, and types from shapes.ts, so the site and the test runner
// can both load this file.

import type { ShapeMove, ShapePuzzle, StickerDef, V3 } from './shapes.ts'

// ─── Small vector helpers (kept here so this file has no runtime imports) ───

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]))

function rotate(axis: V3, angle: number, v: V3): V3 {
  // Rodrigues' formula.
  const c = Math.cos(angle), s = Math.sin(angle)
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)))
}

// ─── The dodecahedron, turned so U is on top and F is in front ──────────────

const PHI = (1 + Math.sqrt(5)) / 2
const signs = [1, -1]

const RAW_VERTICES: V3[] = []
for (const a of signs) for (const b of signs) for (const c of signs) RAW_VERTICES.push([a, b, c])
for (const a of signs) for (const b of signs) {
  RAW_VERTICES.push([0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI])
}

// Face directions of a dodecahedron point at the corners of an icosahedron.
const RAW_NORMALS: V3[] = []
for (const a of signs) for (const b of signs) RAW_NORMALS.push(unit([0, a * PHI, b]), unit([a, 0, b * PHI]), unit([a * PHI, b, 0]))

// Turn the solid so one face points straight up (U), then spin it about the
// vertical so a neighbouring face points to the front (F).
const rawU = RAW_NORMALS.find(n => n[1] > 0.8 && n[2] > 0)!   // an upper face
const toUp = (() => {
  const axis = unit(cross(rawU, [0, 1, 0]))
  const angle = Math.acos(Math.min(1, dot(rawU, [0, 1, 0])))
  return (v: V3) => rotate(axis, angle, v)
})()
const upNormals = RAW_NORMALS.map(toUp)
const firstNeighbour = upNormals.find(n => n[1] > 0.3 && n[1] < 0.6)!
const spin = -Math.atan2(firstNeighbour[0], firstNeighbour[2])
const orient = (v: V3) => rotate([0, 1, 0], spin, toUp(v))

const VERTICES = RAW_VERTICES.map(orient)
const NORMALS = RAW_NORMALS.map(orient)

// Name each face by where it points: U, D, the upper ring, the lower ring.
function faceName(n: V3): string {
  if (n[1] > 0.99) return 'U'
  if (n[1] < -0.99) return 'D'
  const az = Math.round((Math.atan2(n[0], n[2]) * 180) / Math.PI)   // 0 = front, + = right
  const near = (deg: number) => Math.abs(((az - deg + 540) % 360) - 180) < 5
  if (n[1] > 0) {
    if (near(0)) return 'F'
    if (near(72)) return 'R'
    if (near(144)) return 'BR'
    if (near(-144)) return 'BL'
    if (near(-72)) return 'L'
  } else {
    if (near(36)) return 'DR'
    if (near(-36)) return 'DL'
    if (near(108)) return 'DBR'
    if (near(-108)) return 'DBL'
    if (near(180)) return 'B'
  }
  throw new Error(`Unexpected face direction ${az}`)
}

interface Face { name: string; normal: V3; pts: V3[] }

const FACES: Face[] = NORMALS.map(normal => {
  const far = Math.max(...VERTICES.map(v => dot(v, normal)))
  const ring = VERTICES.filter(v => Math.abs(dot(v, normal) - far) < 1e-6)
  const c = scale(normal, far)
  const u = unit(sub(ring[0], c))
  const w = cross(normal, u)
  // Order the corners anticlockwise as seen from outside.
  ring.sort((a, b) => Math.atan2(dot(sub(a, c), w), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), w), dot(sub(b, c), u)))
  return { name: faceName(normal), normal, pts: ring }
})

export const MEGAMINX_FACE_NORMAL: Record<string, V3> = Object.fromEntries(FACES.map(f => [f.name, f.normal]))
/** How far each face is from the centre (all the same). */
export const MEGAMINX_FACE_DIST = dot(FACES[0].pts[0], FACES[0].normal)

// ─── Stickers ───────────────────────────────────────────────────────────────
// On each face, a line parallel to every edge marks where the neighbouring
// face's layer ends. ALPHA is how far along an edge that line meets it.

const ALPHA = 0.3

function faceStickers(face: Face): StickerDef[] {
  const V = face.pts, n = V.length
  const Q: V3[] = [], X: V3[] = [], Y: V3[] = []
  for (let i = 0; i < n; i++) {
    const vi = V[i], next = V[(i + 1) % n], prev = V[(i + n - 1) % n]
    const e1 = sub(next, vi), e2 = sub(prev, vi)
    X.push(add(vi, scale(e1, ALPHA)))          // on the edge towards the next corner
    Y.push(add(vi, scale(e2, ALPHA)))          // on the edge towards the previous corner
    Q.push(add(vi, scale(add(e1, e2), ALPHA))) // inner corner of the corner sticker
  }
  const out: StickerDef[] = [{ color: face.name, pts: Q }]
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    out.push({ color: face.name, pts: [V[i], X[i], Q[i], Y[i]] })   // corner
    out.push({ color: face.name, pts: [X[i], Y[j], Q[j], Q[i]] })   // edge
  }
  return out
}

// Depth of every face-layer cut: the plane through the inner corners next to
// a shared edge, parallel to the neighbouring face.
const CUT_DEPTH = (() => {
  const f = FACES[0]
  const v0 = f.pts[0], v1 = f.pts[1], v4 = f.pts[4]
  const q0 = add(v0, scale(add(sub(v1, v0), sub(v4, v0)), ALPHA))
  const mid = scale(add(v0, v1), 0.5)
  // The neighbour across edge v0-v1 is the face whose normal is closest to that edge's middle.
  const g = FACES.filter(x => x !== f).sort((a, b) => dot(b.normal, mid) - dot(a.normal, mid))[0]
  return dot(q0, g.normal)
})()

// ─── Moves ──────────────────────────────────────────────────────────────────

const FIFTH = (2 * Math.PI) / 5
const SOLVING_FACES = ['U', 'F', 'R', 'L', 'BR', 'BL']

function parseMove(token: string): ShapeMove | null {
  const t = token.replace(/[’‘`´]/g, "'")

  // WCA scramble moves
  const big = /^([RD])(\+\+|--)$/.exec(t)
  if (big) {
    const [, letter, dir] = big
    const kept = letter === 'R' ? 'L' : 'U'               // the layer that stays still
    const axis = scale(MEGAMINX_FACE_NORMAL[kept], -1)    // turn around the opposite side
    const sign = dir === '++' ? 1 : -1
    return { text: t, turn: { axis, depth: -CUT_DEPTH, angle: -2 * FIFTH * sign } }
  }

  // Whole-puzzle rotation
  const rot = /^y(2)?(')?$/.exec(t)
  if (rot) {
    const [, two, prime] = rot
    return {
      text: 'y' + (two ? '2' : '') + (prime ? "'" : ''),
      turn: { axis: [0, 1, 0], depth: -Infinity, angle: -FIFTH * (two ? 2 : 1) * (prime ? -1 : 1) },
    }
  }

  // Face turns
  const m = /^(BR|BL|[UFRL])(2)?(')?$/.exec(t)
  if (!m || !SOLVING_FACES.includes(m[1])) return null
  const [, face, two, prime] = m
  return {
    text: face + (two ? '2' : '') + (prime ? "'" : ''),
    turn: { axis: MEGAMINX_FACE_NORMAL[face], depth: CUT_DEPTH, angle: -FIFTH * (two ? 2 : 1) * (prime ? -1 : 1) },
  }
}

// A common Western colour scheme with white on top.
const PALETTE: Record<string, string> = {
  U: '#f5f5f5', F: '#16a34a', R: '#dc2626', BR: '#1d4ed8', BL: '#facc15', L: '#7e22ce',
  D: '#9ca3af', DR: '#f472b6', DL: '#84cc16', DBR: '#f97316', DBL: '#38bdf8', B: '#fde6b0',
}

export const MEGAMINX: ShapePuzzle = {
  stickers: FACES.flatMap(faceStickers),
  shell: FACES.map(f => f.pts),
  parseMove,
  palette: PALETTE,
}
