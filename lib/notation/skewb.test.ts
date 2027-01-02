// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyShapeAlg, colorAt, cutPolygon, isShapeHome, isShapeSolved, solvedState, unit, type V3 } from './shapes.ts'
import { SKEWB } from './skewb.ts'

const after = (alg: string) => applyShapeAlg(SKEWB, solvedState(SKEWB), alg)
const centre = (alg: string, at: V3) => colorAt(SKEWB, after(alg), at)
const CORNER_MOVES = ['R', 'U', 'L', 'B', 'f', 'r', 'b', 'l']

test('Skewb: 30 stickers, solved at the start', () => {
  assert.equal(SKEWB.stickers.length, 30)
  assert.ok(isShapeSolved(SKEWB, solvedState(SKEWB)))
})

test('Skewb: reads its moves and nothing else', () => {
  for (const m of [...CORNER_MOVES, "R'", "f'", 'x', "y'", 'z2']) assert.ok(SKEWB.parseMove(m), m)
  for (const m of ['R2', 'F', 'M', 'Rw', 'D', 'u', 'x3']) assert.equal(SKEWB.parseMove(m), null, m)
})

test('Skewb: each corner turn done 3 times, or undone, returns home', () => {
  for (const m of CORNER_MOVES) {
    assert.ok(isShapeHome(after(`${m} ${m} ${m}`)), `${m} x3`)
    assert.ok(isShapeHome(after(`${m} ${m}'`)), `${m} ${m}'`)
    assert.ok(!isShapeSolved(SKEWB, after(m)), `${m} scrambles`)
  }
})

test('Skewb: rotations turn the whole puzzle like on a cube', () => {
  for (const m of ['x', 'y', 'z']) {
    assert.ok(isShapeHome(after(`${m} ${m} ${m} ${m}`)), `${m} x4`)
    assert.ok(isShapeSolved(SKEWB, after(m)), `${m} keeps it solved`)
  }
  assert.equal(centre('x', [0, 0, 1]), 'D')   // x like R: the bottom comes to the front
  assert.equal(centre('y', [0, 0, 1]), 'R')   // y like U: the right comes to the front
})

test('Skewb: WCA R turns around DBR, clockwise seen from that corner', () => {
  assert.equal(centre('R', [0, 1, 0]), 'U')   // the top centre stays
  assert.equal(centre('R', [1, 0, 0]), 'D')   // the bottom centre moves up to the right
  assert.equal(centre('R', [0, 0, -1]), 'R')  // the right centre moves to the back
})

test('Skewb: WCA U turns around UBL, so the top centre moves', () => {
  assert.equal(centre('U', [0, 1, 0]), 'B')
  assert.equal(centre('U', [-1, 0, 0]), 'U')
})

test('Skewb: Rubikskewb moves never move the top centre', () => {
  for (const m of ['f', 'r', 'b', 'l', "f'", "r'", "b'", "l'"]) assert.equal(centre(m, [0, 1, 0]), 'U', m)
})

test('Skewb: a sequence followed by its reverse returns home', () => {
  assert.ok(isShapeHome(after("R U' L B' f r' b l x y'  y x' l' b' r f' B L' U R'")))
})

test('Skewb: the cut through the middle is a hexagon', () => {
  assert.equal(cutPolygon(SKEWB, unit([1, -1, -1]), 0).length, 6)
})

test('Skewb: Rubikskewb capitals turn the top corners', () => {
  for (const m of ['rs:F', 'rs:R', 'rs:B', 'rs:L']) {
    assert.ok(isShapeHome(after(`${m} ${m} ${m}`)), `${m} x3`)
    assert.ok(isShapeHome(after(`${m} ${m}'`)), `${m} ${m}'`)
    assert.notEqual(centre(m, [0, 1, 0]), 'U', `${m} moves the top centre`)
  }
  assert.notDeepEqual(after('rs:R'), after('R'))      // UBR, not WCA's DBR
  assert.deepEqual(after('rs:B'), after('U'))         // both turn UBL
  assert.deepEqual(after("rs:f'"), after("f'"))       // lowercase reads the same with or without the prefix
  assert.equal(SKEWB.parseMove("rs:R'")?.text, "rs:R'")
  assert.equal(SKEWB.parseMove('rs:U'), null)
  assert.equal(SKEWB.parseMove('F'), null)            // a bare capital F is not WCA notation
})
