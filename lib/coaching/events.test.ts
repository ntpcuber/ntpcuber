// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  COACHING_EVENTS, COACHING_EVENT_NAMES, EVENT_SEPARATOR, eventForSession, eventIconUrl, eventsLabel,
  isCoachingEvent, joinEvents, shortEventName,
} from './events.ts'

test('the event names already saved on bookings are unchanged, with 3BLD after OH and FTO last', () => {
  assert.deepEqual(COACHING_EVENT_NAMES, [
    '3x3', '2x2', '4x4', '5x5', '6x6', '7x7', 'OH (One-Handed)', '3BLD (3x3 Blindfolded)',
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

test('no event name contains the separator used to save two events', () => {
  for (const name of COACHING_EVENT_NAMES) assert.ok(!name.includes(EVENT_SEPARATOR), name)
})

test('one event covers every session', () => {
  const saved = joinEvents('3x3')
  assert.equal(saved, '3x3')
  assert.deepEqual([1, 2, 3, 4].map(n => eventForSession(saved, n)), ['3x3', '3x3', '3x3', '3x3'])
  assert.equal(eventsLabel(saved), '3x3')
})

test('two events alternate: sessions 1 and 3, then 2 and 4', () => {
  const saved = joinEvents('3x3', 'OH (One-Handed)')
  assert.deepEqual([1, 2, 3, 4].map(n => eventForSession(saved, n)),
    ['3x3', 'OH (One-Handed)', '3x3', 'OH (One-Handed)'])
  assert.equal(eventsLabel(saved), '#1 & #3: 3x3 · #2 & #4: OH (One-Handed)')
})

test('bookings without an event stay empty', () => {
  assert.equal(eventForSession(null, 2), '')
  assert.equal(eventsLabel(undefined), '')
})

test('short names drop the part in brackets', () => {
  assert.equal(shortEventName('3BLD (3x3 Blindfolded)'), '3BLD')
  assert.equal(shortEventName('Square-1'), 'Square-1')
})
