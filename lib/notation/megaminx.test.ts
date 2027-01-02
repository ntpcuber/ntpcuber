// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyShapeAlg, colorAt, cutPolygon, isShapeHome, isShapeSolved, solvedState, type V3 } from './shapes.ts'
import { MEGAMINX, MEGAMINX_FACE_DIST, MEGAMINX_FACE_NORMAL } from './megaminx.ts'

const after = (alg: string) => applyShapeAlg(MEGAMINX, solvedState(MEGAMINX), alg)
const faceCentre = (face: string): V3 => MEGAMINX_FACE_NORMAL[face].map(v => v * MEGAMINX_FACE_DIST) as V3
const centreColour = (alg: string, face: string) => colorAt(MEGAMINX, after(alg), faceCentre(face))
const FACES = ['U', 'F', 'R', 'L', 'BR', 'BL']

test('Megaminx: 12 faces of 11 stickers, solved at the start', () => {
  assert.equal(MEGAMINX.stickers.length, 132)
  assert.equal(Object.keys(MEGAMINX_FACE_NORMAL).length, 12)
  assert.ok(isShapeSolved(MEGAMINX, solvedState(MEGAMINX)))
})

test('Megaminx: faces sit where their names say', () => {
  const n = MEGAMINX_FACE_NORMAL
  assert.ok(n.U[1] > 0.99, 'U on top')
  assert.ok(n.F[2] > 0.8 && Math.abs(n.F[0]) < 1e-9, 'F in front')
  assert.ok(n.R[0] > 0.5 && n.L[0] < -0.5, 'R on the right, L on the left')
  assert.ok(n.BR[2] < 0 && n.BR[0] > 0 && n.BL[2] < 0 && n.BL[0] < 0, 'BR and BL at the back')
})

test('Megaminx: reads its moves and nothing else', () => {
  for (const m of [...FACES, "R'", 'U2', "BR2'", 'R++', 'R--', 'D++', 'D--', 'y', "y2'"]) assert.ok(MEGAMINX.parseMove(m), m)
  for (const m of ['D', 'M', 'R+', 'U++', 'x', 'Rw', 'BRw']) assert.equal(MEGAMINX.parseMove(m), null, m)
})

test('Megaminx: every move done 5 times, or undone, returns home', () => {
  for (const m of [...FACES, 'y']) {
    assert.ok(isShapeHome(after(Array(5).fill(m).join(' '))), `${m} x5`)
    assert.ok(isShapeHome(after(`${m} ${m}'`)), `${m} ${m}'`)
    assert.ok(isShapeHome(after(`${m}2 ${m}2'`)), `${m}2 ${m}2'`)
  }
  for (const m of ['R++', 'D++']) assert.ok(isShapeHome(after(Array(5).fill(m).join(' '))), `${m} x5`)
  assert.ok(isShapeHome(after('R++ R--')))
  assert.ok(isShapeHome(after('D-- D++')))
  for (const m of FACES) assert.ok(!isShapeSolved(MEGAMINX, after(m)), `${m} scrambles`)
})

test('Megaminx: a face turn moves only its own layer', () => {
  assert.equal(centreColour('U', 'U'), 'U')      // the centre just spins
  assert.equal(centreColour('U', 'F'), 'F')      // other centres stay
  const s = after('U')
  // The bottom face is untouched.
  MEGAMINX.stickers.forEach((st, i) => { if (st.color === 'D') assert.ok(s[i].every((v, k) => Math.abs(v - [1, 0, 0, 0, 1, 0, 0, 0, 1][k]) < 1e-9)) })
})

test('Megaminx: R++ keeps the L layer, D++ keeps the U layer', () => {
  assert.equal(centreColour('R++', 'L'), 'L')
  assert.notEqual(centreColour('R++', 'R'), 'R')
  assert.equal(centreColour('D++', 'U'), 'U')
  assert.notEqual(centreColour('D++', 'F'), 'F')
})

test('Megaminx: a sequence followed by its reverse returns home', () => {
  assert.ok(isShapeHome(after("R U R' U' F2 BR BL' L2' R++ D-- U y  y' U' D++ R-- L2 BL BR' F2' U R U' R'")))
})

test('Megaminx: a face cut crosses the 5 edges leaving that face', () => {
  const cut = cutPolygon(MEGAMINX, MEGAMINX_FACE_NORMAL.R, MEGAMINX.parseMove('R')!.turn.depth)
  assert.equal(cut.length, 5)
})
