// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeSlots, isFreeSlot, type SlotRules } from './slots.ts'

const RULES: SlotRules = {
  weekly: [
    { weekday: 6, start: '14:00', end: '17:00' },   // Saturday
    { weekday: 1, start: '19:00', end: '21:00' },   // Monday
  ],
  timeOff: [],
  stepMin: 30,
  bufferMin: 0,
  leadHours: 24,
  horizonDays: 14,
}

// Thursday 17 Dec 2026, 10:00 Bangkok
const NOW = new Date('2026-12-17T10:00:00+07:00')
const at = (s: string) => Date.parse(s)

test('offers start times every step that fit inside the window', () => {
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy: [] })
  const sat = slots.filter(s => s.startsWith('2026-12-19'))
  assert.deepEqual(sat, [
    '2026-12-19T14:00:00+07:00',
    '2026-12-19T14:30:00+07:00',
    '2026-12-19T15:00:00+07:00',
    '2026-12-19T15:30:00+07:00',
    '2026-12-19T16:00:00+07:00',   // ends exactly at 17:00
  ])
})

test('30-minute sessions get one more start time', () => {
  const { slots } = freeSlots({ now: NOW, durationMin: 30, rules: RULES, busy: [] })
  assert.ok(slots.includes('2026-12-19T16:30:00+07:00'))
  assert.ok(!slots.includes('2026-12-19T17:00:00+07:00'))
})

test('respects the lead time', () => {
  // Saturday 14:00 is less than 24 h after Friday 15:00
  const now = new Date('2026-12-18T15:00:00+07:00')
  const { slots } = freeSlots({ now, durationMin: 60, rules: RULES, busy: [] })
  assert.ok(!slots.includes('2026-12-19T14:00:00+07:00'))
  assert.ok(slots.includes('2026-12-19T15:00:00+07:00'))
})

test('respects the horizon', () => {
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy: [] })
  assert.ok(slots.every(s => at(s) <= NOW.getTime() + 14 * 86_400_000))
  assert.ok(slots.includes('2026-12-28T19:00:00+07:00'))     // Monday, 11 days out
  assert.ok(!slots.includes('2027-01-02T14:00:00+07:00'))    // Saturday, 16 days out
})

test('booked sessions and their buffer block overlapping starts', () => {
  const busy = [{ start: at('2026-12-19T15:00:00+07:00'), end: at('2026-12-19T16:00:00+07:00') }]
  const noBuffer = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy }).slots
    .filter(s => s.startsWith('2026-12-19'))
  assert.deepEqual(noBuffer, ['2026-12-19T14:00:00+07:00', '2026-12-19T16:00:00+07:00'])

  const withBuffer = freeSlots({ now: NOW, durationMin: 60, rules: { ...RULES, bufferMin: 15 }, busy }).slots
    .filter(s => s.startsWith('2026-12-19'))
  assert.deepEqual(withBuffer, [])
})

test('a fully booked day is still listed in days', () => {
  const busy = [{ start: at('2026-12-19T14:00:00+07:00'), end: at('2026-12-19T17:00:00+07:00') }]
  const { days, slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy })
  assert.ok(days.includes('2026-12-19'))
  assert.ok(!slots.some(s => s.startsWith('2026-12-19')))
})

test('time off removes the day entirely', () => {
  const rules = { ...RULES, timeOff: [{ start: '2026-12-19T00:00:00+07:00', end: '2026-12-20T00:00:00+07:00' }] }
  const { days, slots } = freeSlots({ now: NOW, durationMin: 60, rules, busy: [] })
  assert.ok(!days.includes('2026-12-19'))
  assert.ok(!slots.some(s => s.startsWith('2026-12-19')))
})

test('mustEndBy cuts off later sessions (promo use-by date)', () => {
  const mustEndBy = at('2026-12-26T00:00:00+07:00')
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy: [], mustEndBy })
  assert.ok(slots.length > 0)
  assert.ok(slots.every(s => at(s) + 3_600_000 <= mustEndBy))
})

test('isFreeSlot accepts any ISO form of a free time', () => {
  const input = { now: NOW, durationMin: 60, rules: RULES, busy: [] }
  assert.equal(isFreeSlot('2026-12-19T07:00:00.000Z', input), true)    // = 14:00 Bangkok
  assert.equal(isFreeSlot('2026-12-19T14:15:00+07:00', input), false)  // not on the grid
  assert.equal(isFreeSlot('2026-12-20T14:00:00+07:00', input), false)  // Sunday: no window
  assert.equal(isFreeSlot('nonsense', input), false)
})
