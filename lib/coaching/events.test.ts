// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { COACHING_EVENTS, COACHING_EVENT_NAMES, eventIconUrl, isCoachingEvent } from './events.ts'

test('the event names already saved on bookings are unchanged, with FTO added last', () => {
  assert.deepEqual(COACHING_EVENT_NAMES, [
    '3x3', '2x2', '4x4', '5x5', '6x6', '7x7', 'OH (One-Handed)',
    'Skewb', 'Pyraminx', 'Square-1', 'Megaminx', 'FTO (Face Turning Octahedron)',
  ])
})

test('every event fits the 50-character limit the bookings API allows', () => {
  for (const e of COACHING_EVENTS) assert.ok(e.name.length <= 50, e.name)
})

test('every event has its own icon, and each icon file exists', () => {
  const icons = COACHING_EVENTS.map(e => e.icon)
  assert.equal(new Set(icons).size, icons.length)
  for (const e of COACHING_EVENTS) {
    const file = new URL(`../../public${eventIconUrl(e)}`, import.meta.url)
    assert.ok(existsSync(file), eventIconUrl(e))
    assert.match(readFileSync(file, 'utf8'), /^<svg[\s\S]*<\/svg>\s*$/)
  }
})

test('isCoachingEvent accepts only listed names, exactly', () => {
  assert.ok(isCoachingEvent('FTO (Face Turning Octahedron)'))
  assert.ok(isCoachingEvent('3x3'))
  assert.ok(!isCoachingEvent('fto'))
  assert.ok(!isCoachingEvent('Clock'))
  assert.ok(!isCoachingEvent(''))
})
