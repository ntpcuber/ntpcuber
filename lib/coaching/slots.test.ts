// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WEEK_MS, freeSlots, isFreeSlot, planExtraWeeks, weeklyStarts, type SlotRules } from './slots.ts'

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

// ── Mastery Pack: the same time four weeks in a row ──────────────────────────

const HOUR_MS = 3_600_000
const busyAt = (s: string, minutes = 60) => ({ start: at(s), end: at(s) + minutes * 60_000 })

test('weeklyStarts gives the same Bangkok time each week', () => {
  const starts = weeklyStarts(at('2026-12-19T14:00:00+07:00'), 4)
  assert.deepEqual(starts.map(s => new Date(s + 7 * HOUR_MS).toISOString().slice(0, 16)), [
    '2026-12-19T14:00', '2026-12-26T14:00', '2027-01-02T14:00', '2027-01-09T14:00',
  ])
  assert.deepEqual(weeklyStarts(at('2026-12-19T14:00:00+07:00')), [at('2026-12-19T14:00:00+07:00')])
})

test('weeks: 1 gives exactly the same result as before', () => {
  const busy = [busyAt('2026-12-26T15:00:00+07:00')]
  const a = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy })
  const b = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy, weeks: 1 })
  assert.deepEqual(a, b)
})

test('a pack start time is hidden when any later week is booked', () => {
  // Week 3 of a Saturday 14:00 start is 2 Jan; someone has 2 Jan 14:00–15:00.
  const busy = [busyAt('2027-01-02T14:00:00+07:00')]
  const single = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy }).slots
  const pack = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy, weeks: 4 }).slots
  assert.ok(single.includes('2026-12-19T14:00:00+07:00'))
  assert.ok(!pack.includes('2026-12-19T14:00:00+07:00'))   // 2 Jan is week 3
  assert.ok(!pack.includes('2026-12-26T14:00:00+07:00'))   // 2 Jan is week 2
  assert.ok(pack.includes('2026-12-19T16:00:00+07:00'))    // other times unaffected
})

test('the buffer is checked in every week', () => {
  const rules = { ...RULES, bufferMin: 15 }
  // 26 Dec 15:00–16:00 is booked: a 14:00–15:00 start has no 15-minute gap that week.
  const busy = [busyAt('2026-12-26T15:00:00+07:00')]
  const pack = freeSlots({ now: NOW, durationMin: 60, rules, busy, weeks: 4 }).slots
  assert.ok(!pack.includes('2026-12-19T14:00:00+07:00'))
  assert.ok(freeSlots({ now: NOW, durationMin: 60, rules, busy }).slots.includes('2026-12-19T14:00:00+07:00'))
})

test('the horizon limits the first session only; busy times far ahead still count', () => {
  // Monday 28 Dec 19:00 is 11 days out; its 4th week is 18 Jan, past the 14-day horizon.
  const free = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy: [], weeks: 4 }).slots
  assert.ok(free.includes('2026-12-28T19:00:00+07:00'))
  const busy = [busyAt('2027-01-18T19:00:00+07:00')]
  const blocked = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy, weeks: 4 }).slots
  assert.ok(!blocked.includes('2026-12-28T19:00:00+07:00'))
  assert.ok(blocked.every(s => at(s) <= NOW.getTime() + 14 * 86_400_000))
})

test('time off in a later week removes that start time from the day', () => {
  // A day off on Saturday 9 Jan: every Saturday start whose 4 weeks reach 9 Jan goes.
  const rules = { ...RULES, timeOff: [{ start: '2027-01-09T00:00:00+07:00', end: '2027-01-10T00:00:00+07:00' }] }
  const { days, slots } = freeSlots({ now: NOW, durationMin: 60, rules, busy: [], weeks: 4 })
  assert.ok(!slots.some(s => s.startsWith('2026-12-19')))   // weeks 19, 26, 2, 9
  assert.ok(!days.includes('2026-12-19'))
  assert.ok(slots.some(s => s.startsWith('2026-12-21')))    // Monday is unaffected
})

test('a fully booked later week marks the day full, not missing', () => {
  const busy = [{ start: at('2026-12-26T14:00:00+07:00'), end: at('2026-12-26T17:00:00+07:00') }]
  const { days, slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy, weeks: 4 })
  assert.ok(days.includes('2026-12-19'))
  assert.ok(!slots.some(s => s.startsWith('2026-12-19')))
})

test('the promo use-by date applies to the 4th week', () => {
  // Use by 10 Jan 00:00: a Saturday 19 Dec start ends its 4th week on 9 Jan (ok);
  // Saturday 26 Dec would end on 16 Jan (too late).
  const mustEndBy = at('2027-01-10T00:00:00+07:00')
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules: RULES, busy: [], mustEndBy, weeks: 4 })
  assert.ok(slots.includes('2026-12-19T14:00:00+07:00'))
  assert.ok(!slots.includes('2026-12-26T14:00:00+07:00'))
  assert.ok(slots.every(s => at(s) + 3 * WEEK_MS + HOUR_MS <= mustEndBy))
})

test('isFreeSlot checks all four weeks', () => {
  const busy = [busyAt('2027-01-09T14:00:00+07:00')]
  const input = { now: NOW, durationMin: 60, rules: RULES, busy }
  assert.equal(isFreeSlot('2026-12-19T14:00:00+07:00', input), true)
  assert.equal(isFreeSlot('2026-12-19T14:00:00+07:00', { ...input, weeks: 4 }), false)
})

// ── Packs already running: "Add remaining weeks" ─────────────────────────────

test('planExtraWeeks holds the same time on the following weeks', () => {
  const plan = planExtraWeeks({
    after: at('2026-12-21T20:00:00+07:00'), count: 2, durationMin: 60,
    rules: { timeOff: [], bufferMin: 15 }, busy: [],
  })
  assert.deepEqual(plan.hold, ['2026-12-28T20:00:00+07:00', '2027-01-04T20:00:00+07:00'])
  assert.deepEqual(plan.skipped, [])
})

test('planExtraWeeks skips weeks that clash, are days off or are past the use-by date', () => {
  const plan = planExtraWeeks({
    after: at('2026-12-21T20:00:00+07:00'), count: 3, durationMin: 60,
    rules: {
      timeOff: [{ start: '2027-01-04T00:00:00+07:00', end: '2027-01-05T00:00:00+07:00' }],
      bufferMin: 15,
    },
    // Ends 20:00 on 28 Dec, inside the 15-minute buffer.
    busy: [{ start: at('2026-12-28T19:00:00+07:00'), end: at('2026-12-28T20:00:00+07:00') }],
    mustEndBy: at('2027-01-11T00:00:00+07:00'),
  })
  assert.deepEqual(plan.hold, [])
  assert.deepEqual(plan.skipped, [
    { start: '2026-12-28T20:00:00+07:00', reason: 'taken' },
    { start: '2027-01-04T20:00:00+07:00', reason: 'time_off' },
    { start: '2027-01-11T20:00:00+07:00', reason: 'past_use_by' },
  ])
})

test('planExtraWeeks with nothing left to add holds nothing', () => {
  const plan = planExtraWeeks({
    after: at('2026-12-21T20:00:00+07:00'), count: 0, durationMin: 60,
    rules: { timeOff: [], bufferMin: 15 }, busy: [],
  })
  assert.deepEqual(plan, { hold: [], skipped: [] })
})
