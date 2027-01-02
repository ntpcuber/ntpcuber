// lib/notation/skewb.ts
// The Skewb for the shape engine (shapes.ts). It is a cube [-1, 1]³ cut by four
// planes through its centre, each at right angles to a corner-to-corner line.
// A turn rotates half the puzzle 120° around one corner.
//
// Held in the WCA orientation: white (U) on top, green (F) in front.
// Two notations are read:
//   - WCA notation (used in official scrambles): R, U, L, B. Each turns around
//     a corner of the puzzle as you look at it with U, F and R visible:
//       R = bottom right at the back (DBR), U = top at the back left (UBL),
//       L = bottom left at the front (DFL), B = the hidden back corner (DBL).
//   - Rubikskewb notation: lowercase f, r, b, l turn the four bottom corners
//       f = DFR, r = DBR, b = DBL, l = DFL (the top centre never moves);
//     capital F, R, B, L turn the four top corners
//       F = UFR, R = UBR, B = UBL, L = UFL.
//     Capital R, B, L clash with WCA letters, so Rubikskewb moves can be
//     written with the prefix "rs:" (e.g. "rs:R'"), which the move pad always
//     uses. Lowercase f, r, b, l are also read without the prefix.
// Every turn is 120° clockwise as seen looking at its corner from outside;
// a prime (') turns the other way. x, y, z turn the whole puzzle like R, U, F
// on a cube, with ' and 2.

// Types only: the site and the test runner can then both load this file (see shapes.ts).
import type { ShapeMove, ShapePuzzle, StickerDef, V3 } from './shapes.ts'

const unit = (v: V3): V3 => {
  const n = Math.hypot(v[0], v[1], v[2])
  return [v[0] / n, v[1] / n, v[2] / n]
}

type FaceKey = 'U' | 'D' | 'R' | 'L' | 'F' | 'B'

// Outward normal and two directions along each face.
const FACES: Record<FaceKey, [V3, V3, V3]> = {
  U: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  D: [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  L: [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
  F: [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  B: [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
}

const at = (n: V3, u: V3, v: V3, a: number, b: number): V3 =>
  [n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b]

function buildStickers(): StickerDef[] {
  const out: StickerDef[] = []
  for (const [color, [n, u, v]] of Object.entries(FACES) as [FaceKey, [V3, V3, V3]][]) {
    // The centre is a square standing on its corner, touching the middle of each edge.
    out.push({ color, pts: [at(n, u, v, 1, 0), at(n, u, v, 0, 1), at(n, u, v, -1, 0), at(n, u, v, 0, -1)] })
    // Four corner triangles.
    for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      out.push({ color, pts: [at(n, u, v, a, b), at(n, u, v, a, 0), at(n, u, v, 0, b)] })
    }
  }
  return out
}

function buildShell(): V3[][] {
  return Object.values(FACES).map(([n, u, v]) => [
    at(n, u, v, 1, 1), at(n, u, v, -1, 1), at(n, u, v, -1, -1), at(n, u, v, 1, -1),
  ])
}

const CORNER: Record<string, V3> = {
  DBR: [1, -1, -1], UBL: [-1, 1, -1], DFL: [-1, -1, 1], DBL: [-1, -1, -1], DFR: [1, -1, 1],
  UFR: [1, 1, 1], UBR: [1, 1, -1], UFL: [-1, 1, 1],
}

/** WCA letters → the corner each turns around. */
export const WCA_CORNERS = { R: 'DBR', U: 'UBL', L: 'DFL', B: 'DBL' } as const

/**
 * Rubikskewb letters → the corner each turns around, and the direction of a
 * plain (unprimed) move: 1 = clockwise seen from that corner, -1 = the other way.
 * The capital corners were confirmed by P'Jashan; change `dir` here if a
 * direction turns out to be the other way.
 */
export const RUBIKSKEWB_CORNERS = {
  f: { corner: 'DFR', dir: 1 },
  r: { corner: 'DBR', dir: 1 },
  b: { corner: 'DBL', dir: 1 },
  l: { corner: 'DFL', dir: 1 },
  F: { corner: 'UFR', dir: 1 },
  R: { corner: 'UBR', dir: 1 },
  B: { corner: 'UBL', dir: 1 },
  L: { corner: 'UFL', dir: 1 },
} as const

/** Marks a move as Rubikskewb notation, so capital R, B, L aren't read as WCA moves. */
export const RUBIKSKEWB_PREFIX = 'rs:'

const ROTATION_AXIS: Record<'x' | 'y' | 'z', V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

const MOVE_RE = /^([RULB]|[frbl]|[xyz])(2)?(')?$/
const RUBIKSKEWB_RE = /^rs:([FRBLfrbl])(')?$/

const cornerTurn = (corner: string, dir: number, sign: number) =>
  ({ axis: unit(CORNER[corner]), depth: 0, angle: -(2 * Math.PI / 3) * dir * sign })

function parseMove(token: string): ShapeMove | null {
  const clean = token.replace(/[’‘`´]/g, "'")
  const rs = RUBIKSKEWB_RE.exec(clean)
  if (rs) {
    const [, letter, prime] = rs
    const { corner, dir } = RUBIKSKEWB_CORNERS[letter as keyof typeof RUBIKSKEWB_CORNERS]
    return { text: RUBIKSKEWB_PREFIX + letter + (prime ? "'" : ''), turn: cornerTurn(corner, dir, prime ? -1 : 1) }
  }
  const m = MOVE_RE.exec(clean)
  if (!m) return null
  const [, letter, two, prime] = m
  const sign = prime ? -1 : 1

  if (letter in ROTATION_AXIS) {
    // Like R, U, F on a cube: a quarter turn clockwise seen from +x, +y, +z.
    const angle = -(Math.PI / 2) * sign * (two ? 2 : 1)
    return {
      text: letter + (two ? '2' : '') + (prime ? "'" : ''),
      turn: { axis: ROTATION_AXIS[letter as 'x' | 'y' | 'z'], depth: -Infinity, angle },
    }
  }
  if (two) return null   // corner turns have no double turn

  let corner: string, dir: number
  if (letter in WCA_CORNERS) {
    corner = WCA_CORNERS[letter as keyof typeof WCA_CORNERS]; dir = 1
  } else {
    ({ corner, dir } = RUBIKSKEWB_CORNERS[letter as keyof typeof RUBIKSKEWB_CORNERS])
  }
  return { text: letter + (prime ? "'" : ''), turn: cornerTurn(corner, dir, sign) }
}

export const SKEWB: ShapePuzzle = {
  stickers: buildStickers(),
  shell: buildShell(),
  parseMove,
  palette: { U: '#f5f5f5', D: '#facc15', F: '#16a34a', B: '#2563eb', R: '#dc2626', L: '#f97316' },
}
