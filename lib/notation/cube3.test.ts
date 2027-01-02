// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyAlg, faceStickers, invertMove, isHome, isSolved, parseAlg, parseMove, solvedCube,
  type Face,
} from './cube3.ts'

const ALL_MOVES = [
  'U', 'D', 'R', 'L', 'F', 'B',
  'Uw', 'Dw', 'Rw', 'Lw', 'Fw', 'Bw',
  'u', 'd', 'r', 'l', 'f', 'b',
  'M', 'E', 'S', 'x', 'y', 'z',
]

const after = (alg: string) => applyAlg(solvedCube(), alg)
const col = (s: Face[], c: number) => [s[c], s[c + 3], s[c + 6]]
const row = (s: Face[], r: number) => s.slice(r * 3, r * 3 + 3)

test('parseMove: reads plain, prime, double and wide moves', () => {
  assert.equal(parseMove('R')?.text, 'R')
  assert.equal(parseMove("R'")?.text, "R'")
  assert.equal(parseMove('R2')?.text, 'R2')
  assert.equal(parseMove("R2'")?.text, "R2'")
  assert.equal(parseMove('R2')?.turn.quarter, -2)      // spins like R
  assert.equal(parseMove("R2'")?.turn.quarter, 2)      // spins the other way
  assert.deepEqual(after("R2'"), after('R2'))           // but ends the same
  assert.equal(parseMove('R’')?.text, "R'")          // curly apostrophe from phones
  assert.equal(parseMove("Rw'")?.text, "Rw'")
  assert.equal(parseMove('r2')?.text, 'r2')
  assert.equal(parseMove('x')?.turn.layers.length, 3)
  assert.equal(parseMove('Q'), null)
  assert.equal(parseMove('R3'), null)
  assert.equal(parseMove('rw'), null)
  assert.equal(parseMove('m'), null)
})

test('parseAlg: skips brackets and the "alt:" label, reports the bad token', () => {
  const ok = parseAlg("[U'] R U R' U R U2' R'")
  assert.ok('moves' in ok && ok.moves.length === 8)
  const alt = parseAlg("alt: [U2] R U R'")
  assert.ok('moves' in alt && alt.moves.length === 4)
  assert.deepEqual(parseAlg('R U X'), { error: 'X' })
})

test('every move done 4 times, or undone, returns the cube home', () => {
  for (const m of ALL_MOVES) {
    assert.ok(isHome(after(`${m} ${m} ${m} ${m}`)), `${m} x4`)
    assert.ok(isHome(after(`${m} ${m}'`)), `${m} ${m}'`)
    assert.ok(isHome(after(`${m}2 ${m}2`)), `${m}2 x2`)
    assert.deepEqual(after(`${m}2`), after(`${m} ${m}`), `${m}2 = ${m} ${m}`)
    assert.ok(!isHome(after(m)), `${m} changes the cube`)
  }
})

test('invertMove undoes every move', () => {
  for (const m of ALL_MOVES) for (const v of [m, `${m}'`, `${m}2`]) {
    const mv = parseMove(v)!
    assert.ok(isHome(after(`${v} ${invertMove(mv).text}`)), v)
  }
})

test('face turns move stickers the way WCA notation says', () => {
  // R: the front's right column goes up, so U's right column becomes green.
  assert.deepEqual(col(faceStickers(after('R'), 'U'), 2), ['F', 'F', 'F'])
  assert.deepEqual(col(faceStickers(after('R'), 'F'), 2), ['D', 'D', 'D'])
  // L: the top's left column comes down to the front.
  assert.deepEqual(col(faceStickers(after('L'), 'F'), 0), ['U', 'U', 'U'])
  // U: the front's top row goes left, so the front's top row becomes red.
  assert.deepEqual(row(faceStickers(after('U'), 'F'), 0), ['R', 'R', 'R'])
  // D: the front's bottom row goes right, so it becomes orange.
  assert.deepEqual(row(faceStickers(after('D'), 'F'), 2), ['L', 'L', 'L'])
  // F: the left side moves onto the top's front row.
  assert.deepEqual(row(faceStickers(after('F'), 'U'), 2), ['L', 'L', 'L'])
  // B: the right side moves onto the top's back row.
  assert.deepEqual(row(faceStickers(after('B'), 'U'), 0), ['R', 'R', 'R'])
})

test('slice moves follow their face: M like L, E like D, S like F', () => {
  assert.deepEqual(col(faceStickers(after('M'), 'F'), 1), ['U', 'U', 'U'])
  assert.deepEqual(row(faceStickers(after('E'), 'F'), 1), ['L', 'L', 'L'])
  assert.deepEqual(row(faceStickers(after('S'), 'U'), 1), ['L', 'L', 'L'])
})

test('rotations follow their face: x like R, y like U, z like F', () => {
  assert.deepEqual(faceStickers(after('x'), 'F'), Array(9).fill('D'))
  assert.deepEqual(faceStickers(after('y'), 'F'), Array(9).fill('R'))
  assert.deepEqual(faceStickers(after('z'), 'U'), Array(9).fill('L'))
  assert.ok(isSolved(after('x y z')), 'a rotation leaves the cube solved')
})

test('wide turns and rotations match their face-and-slice forms', () => {
  assert.deepEqual(after('r'), after('Rw'))
  assert.deepEqual(after('Rw'), after("R M'"))
  assert.deepEqual(after('Lw'), after('L M'))
  assert.deepEqual(after('Uw'), after("U E'"))
  assert.deepEqual(after('Dw'), after('D E'))
  assert.deepEqual(after('Fw'), after('F S'))
  assert.deepEqual(after('Bw'), after("B S'"))
  assert.deepEqual(after('x'), after("R M' L'"))
  assert.deepEqual(after('y'), after("U E' D'"))
  assert.deepEqual(after('z'), after("F S B'"))
})

test('known algorithms have their known order', () => {
  const times = (alg: string, n: number) => Array(n).fill(alg).join(' ')
  const sexy = "R U R' U'"
  const sune = "R U R' U R U2 R'"
  const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'"
  assert.ok(!isHome(after(times(sexy, 5))))
  assert.ok(isHome(after(times(sexy, 6))), 'sexy move x6')
  assert.ok(isHome(after(times(sune, 6))), 'Sune x6')
  assert.ok(!isSolved(after(tPerm)))
  // Two T-perms solve every sticker but leave the U centre turned 180°, as on a
  // real cube, so this checks the stickers rather than isHome.
  assert.ok(isSolved(after(times(tPerm, 2))), 'T-perm x2')
})

// ─── 2x2 ────────────────────────────────────────────────────────────────────

const after2 = (alg: string) => applyAlg(solvedCube(2), alg)

test('2x2: 8 pieces, 4 stickers per face', () => {
  assert.equal(solvedCube(2).length, 8)
  assert.deepEqual(faceStickers(solvedCube(2), 'U'), ['U', 'U', 'U', 'U'])
  assert.ok(isSolved(solvedCube(2)))
})

test('2x2: every face move and rotation done 4 times returns home', () => {
  for (const m of ['U', 'D', 'R', 'L', 'F', 'B', 'x', 'y', 'z']) {
    assert.ok(isHome(after2(`${m} ${m} ${m} ${m}`)), `${m} x4`)
    assert.ok(isHome(after2(`${m} ${m}'`)), `${m} ${m}'`)
    assert.ok(!isHome(after2(m)), `${m} changes the cube`)
  }
})

test('2x2: moves land like on the 3x3', () => {
  const c2 = (s: Face[], c: number) => [s[c], s[c + 2]]
  // R: the right column of U becomes green.
  assert.deepEqual(c2(faceStickers(after2('R'), 'U'), 1), ['F', 'F'])
  assert.deepEqual(c2(faceStickers(after2('R'), 'U'), 0), ['U', 'U'])
  // U: the front's top row becomes red.
  assert.deepEqual(faceStickers(after2('U'), 'F').slice(0, 2), ['R', 'R'])
  // x: the front shows the bottom colour.
  assert.deepEqual(faceStickers(after2('x'), 'F'), ['D', 'D', 'D', 'D'])
})

test('2x2: known algorithms have their known order', () => {
  const times = (alg: string, n: number) => Array(n).fill(alg).join(' ')
  assert.ok(isHome(after2(times("R U R' U'", 6))), 'sexy move x6')
  assert.ok(isSolved(after2(times("R U R' U R U2 R'", 6))), 'Sune x6')
  assert.ok(!isSolved(after2("R U R' U R U2 R'")))
})
