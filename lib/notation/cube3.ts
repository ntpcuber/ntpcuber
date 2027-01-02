// lib/notation/cube3.ts
// The move engine for the 3x3 and the 2x2: reads WCA notation and tracks where
// every piece is. Pure helpers with no imports, so the unit tests (`npm test`)
// can run them. Puzzles that aren't cubes get their own file in lib/notation/.
//
// Coordinates: x points to R, y points to U, z points to F.
// On a 3x3 each piece (cubie) sits at x, y, z in {-1, 0, 1}; the centre (0,0,0)
// is left out. On a 2x2 the pieces sit at {-1, 1}: there is no middle layer, so
// the same face moves (layer 1 or -1) and rotations (all layers) work unchanged.
// A turn rotates every cubie in some layers about one axis. `quarter` counts
// quarter turns by the right-hand rule: positive = anticlockwise when looking
// from the positive end of the axis. So R (clockwise, seen from the right) is
// quarter -1 about x, and L (clockwise, seen from the left) is quarter +1 about x.

export type Axis = 'x' | 'y' | 'z'
export type Vec3 = [number, number, number]
/** 3x3 rotation matrix, rows first. Entries are always -1, 0 or 1. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

export interface Turn {
  axis: Axis
  /** Layer positions along the axis that turn, e.g. [1] for R, [0, 1] for Rw, [-1, 0, 1] for x. */
  layers: number[]
  /**
   * Signed quarter turns about the axis (right-hand rule). A double turn is
   * 2 or -2: both end in the same place, the sign only says which way it spins
   * (R2 spins like R, R2' the other way), which the 3D cube shows.
   */
  quarter: -2 | -1 | 1 | 2
}

export interface Move {
  /** The move as written in standard form, e.g. "R'", "Rw2", "R2'", "x". */
  text: string
  turn: Turn
}

export interface Cubie {
  /** Where the piece starts, which also names it, e.g. [1, 1, 1] is the UFR corner. */
  home: Vec3
  pos: Vec3
  /** Rotation from its starting orientation. */
  rot: Mat3
}

export type Cube = Cubie[]

export type Face = 'U' | 'D' | 'R' | 'L' | 'F' | 'B'

/** Outward direction of each face. */
export const FACE_NORMAL: Record<Face, Vec3> = {
  U: [0, 1, 0], D: [0, -1, 0],
  R: [1, 0, 0], L: [-1, 0, 0],
  F: [0, 0, 1], B: [0, 0, -1],
}

/** WCA colour scheme in the WCA scrambling orientation: white top, green front. */
export const FACE_COLOR: Record<Face, string> = {
  U: 'white', D: 'yellow', F: 'green', B: 'blue', R: 'red', L: 'orange',
}

// ─── The moves ──────────────────────────────────────────────────────────────
// For each base letter: the axis, the layers it turns, and the quarter for
// one clockwise turn of that letter.

interface BaseMove { axis: Axis; layers: number[]; quarter: -1 | 1 }

const FACE_MOVES: Record<Face, BaseMove> = {
  R: { axis: 'x', layers: [1], quarter: -1 },
  L: { axis: 'x', layers: [-1], quarter: 1 },
  U: { axis: 'y', layers: [1], quarter: -1 },
  D: { axis: 'y', layers: [-1], quarter: 1 },
  F: { axis: 'z', layers: [1], quarter: -1 },
  B: { axis: 'z', layers: [-1], quarter: 1 },
}

// Slice moves follow a face: M like L, E like D, S like F.
const SLICE_MOVES: Record<'M' | 'E' | 'S', BaseMove> = {
  M: { axis: 'x', layers: [0], quarter: 1 },
  E: { axis: 'y', layers: [0], quarter: 1 },
  S: { axis: 'z', layers: [0], quarter: -1 },
}

// Whole-cube rotations follow a face: x like R, y like U, z like F.
const ROTATIONS: Record<'x' | 'y' | 'z', BaseMove> = {
  x: { axis: 'x', layers: [-1, 0, 1], quarter: -1 },
  y: { axis: 'y', layers: [-1, 0, 1], quarter: -1 },
  z: { axis: 'z', layers: [-1, 0, 1], quarter: -1 },
}

/** A wide turn moves the face layer and the middle layer next to it. */
function wide(face: Face): BaseMove {
  const m = FACE_MOVES[face]
  return { ...m, layers: m.layers[0] === 1 ? [0, 1] : [-1, 0] }
}

// One move: the letter, then optional "w" (Rw) or a lowercase face (r),
// then an optional amount 2, then an optional prime. "R2'" is allowed: it ends
// like R2 but spins the other way.
const MOVE_RE = /^([URFDLB]w|[URFDLB]|[urfdlb]|[MES]|[xyz])(2)?(')?$/

/** Turns a single token into a move, or null if it isn't 3x3 notation. */
export function parseMove(token: string): Move | null {
  const clean = token.replace(/[’‘`´]/g, "'")
  const m = MOVE_RE.exec(clean)
  if (!m) return null
  const [, letter, two, prime] = m

  let base: BaseMove
  let name: string
  if (letter.length === 2) {                         // Rw
    base = wide(letter[0] as Face); name = letter
  } else if (letter in FACE_MOVES) {                 // R
    base = FACE_MOVES[letter as Face]; name = letter
  } else if ('urfdlb'.includes(letter)) {            // r: same as Rw
    base = wide(letter.toUpperCase() as Face); name = letter
  } else if (letter in SLICE_MOVES) {                // M
    base = SLICE_MOVES[letter as 'M' | 'E' | 'S']; name = letter
  } else {                                           // x
    base = ROTATIONS[letter as 'x' | 'y' | 'z']; name = letter
  }

  const sign = prime ? -1 : 1
  const quarter = (base.quarter * sign * (two ? 2 : 1)) as Turn['quarter']
  return {
    text: name + (two ? '2' : '') + (prime ? "'" : ''),
    turn: { axis: base.axis, layers: base.layers, quarter },
  }
}

/**
 * Reads a whole sequence like "R U R' U'". Brackets and the "alt:" label used
 * in the site's algorithm data are skipped, so "[U'] R U R'" reads as U' R U R'.
 * Returns the moves, or the first token it couldn't read.
 */
export function parseAlg(text: string): { moves: Move[] } | { error: string } {
  const tokens = text.replace(/^\s*alt:/i, '').replace(/[[\]()]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const moves: Move[] = []
  for (const t of tokens) {
    const move = parseMove(t)
    if (!move) return { error: t }
    moves.push(move)
  }
  return { moves }
}

/** The move that undoes this one: R → R', R' → R, R2 → R2'. */
export function invertMove(move: Move): Move {
  const { text, turn } = move
  const plain = text.replace(/'$/, '')
  return {
    text: text.endsWith("'") ? plain : plain + "'",
    turn: { ...turn, quarter: -turn.quarter as Turn['quarter'] },
  }
}

// ─── Cube state ─────────────────────────────────────────────────────────────

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

export type CubeSize = 2 | 3

/** Piece positions along each axis for a cube size. */
export function layerCoords(size: CubeSize): number[] {
  return size === 3 ? [-1, 0, 1] : [-1, 1]
}

/** The solved cube, each piece in its home position: 26 pieces on a 3x3, 8 on a 2x2. */
export function solvedCube(size: CubeSize = 3): Cube {
  const cube: Cube = []
  const c = layerCoords(size)
  for (const x of c) for (const y of c) for (const z of c) {
    if (x === 0 && y === 0 && z === 0) continue
    cube.push({ home: [x, y, z], pos: [x, y, z], rot: IDENTITY })
  }
  return cube
}

const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 }

/** Rotation matrix for quarter turns about an axis (right-hand rule). */
export function turnMatrix(axis: Axis, quarter: number): Mat3 {
  const q = ((quarter % 4) + 4) % 4
  const c = [1, 0, -1, 0][q]
  const s = [0, 1, 0, -1][q]
  const n = -s + 0   // + 0 avoids -0
  switch (axis) {
    case 'x': return [1, 0, 0, 0, c, n, 0, s, c]
    case 'y': return [c, 0, s, 0, 1, 0, n, 0, c]
    case 'z': return [c, n, 0, s, c, 0, 0, 0, 1]
  }
}

export function mulMat(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as Mat3
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let sum = 0
    for (let k = 0; k < 3; k++) sum += a[i * 3 + k] * b[k * 3 + j]
    r[i * 3 + j] = sum + 0   // + 0 turns -0 into 0, so equal cubes compare equal
  }
  return r
}

export function mulVec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + 0,
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2] + 0,
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2] + 0,
  ]
}

/** Is this piece in one of the turning layers? */
export function inTurn(cubie: Cubie, turn: Turn): boolean {
  return turn.layers.includes(cubie.pos[AXIS_INDEX[turn.axis]])
}

/** Applies one turn and returns a new cube; the old one is left as it was. */
export function applyTurn(cube: Cube, turn: Turn): Cube {
  const m = turnMatrix(turn.axis, turn.quarter)
  return cube.map(c => inTurn(c, turn)
    ? { home: c.home, pos: mulVec(m, c.pos), rot: mulMat(m, c.rot) }
    : c)
}

export function applyMoves(cube: Cube, moves: Move[]): Cube {
  return moves.reduce((c, mv) => applyTurn(c, mv.turn), cube)
}

/** Applies a sequence written as text. Throws if it has a token that isn't 3x3 notation. */
export function applyAlg(cube: Cube, text: string): Cube {
  const parsed = parseAlg(text)
  if ('error' in parsed) throw new Error(`Not 3x3 notation: ${parsed.error}`)
  return applyMoves(cube, parsed.moves)
}

// ─── Stickers ───────────────────────────────────────────────────────────────

const FACES: Face[] = ['U', 'D', 'R', 'L', 'F', 'B']

function sameVec(a: Vec3, b: Vec3) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
}

/** The face whose outward direction is this vector. */
export function faceOf(normal: Vec3): Face {
  return FACES.find(f => sameVec(FACE_NORMAL[f], normal))!
}

/** The stickers a piece has at home: one per face it touches. */
export function homeStickers(home: Vec3): Face[] {
  return FACES.filter(f => {
    const n = FACE_NORMAL[f]
    return n.some((v, i) => v !== 0 && v === home[i])
  })
}

/**
 * The colour of the sticker at a position, facing a direction.
 * Returns the face the sticker came from (its colour is FACE_COLOR of that face),
 * or null if no sticker is there.
 */
export function stickerAt(cube: Cube, pos: Vec3, normal: Vec3): Face | null {
  const c = cube.find(p => sameVec(p.pos, pos))
  if (!c) return null
  for (const f of homeStickers(c.home)) {
    if (sameVec(mulVec(c.rot, FACE_NORMAL[f]), normal)) return f
  }
  return null
}

/** 3 on a 3x3 (it has pieces in a middle layer), 2 on a 2x2. */
export function cubeSize(cube: Cube): CubeSize {
  return cube.some(c => c.pos.includes(0)) ? 3 : 2
}

/**
 * All stickers of a face (9 on a 3x3, 4 on a 2x2), read as you look straight
 * at it, top row first, left to right. U is read with B at the top; D with F
 * at the top; the side faces with U at the top.
 */
export function faceStickers(cube: Cube, face: Face): Face[] {
  // [right, up] directions on the face as you look at it.
  const view: Record<Face, [Vec3, Vec3]> = {
    F: [[1, 0, 0], [0, 1, 0]],
    B: [[-1, 0, 0], [0, 1, 0]],
    R: [[0, 0, -1], [0, 1, 0]],
    L: [[0, 0, 1], [0, 1, 0]],
    U: [[1, 0, 0], [0, 0, -1]],
    D: [[1, 0, 0], [0, 0, 1]],
  }
  const n = FACE_NORMAL[face]
  const [right, up] = view[face]
  const out: Face[] = []
  const coords = layerCoords(cubeSize(cube))
  for (const row of [...coords].reverse()) for (const col of coords) {
    const pos = [0, 1, 2].map(i => n[i] + right[i] * col + up[i] * row) as Vec3
    out.push(stickerAt(cube, pos, n)!)
  }
  return out
}

/** True when every face shows one colour, in any orientation. */
export function isSolved(cube: Cube): boolean {
  return FACES.every(f => new Set(faceStickers(cube, f)).size === 1)
}

/** True when every piece is home and unturned: solved and in the starting orientation. */
export function isHome(cube: Cube): boolean {
  return cube.every(c => sameVec(c.pos, c.home) && c.rot.every((v, i) => v === IDENTITY[i]))
}
