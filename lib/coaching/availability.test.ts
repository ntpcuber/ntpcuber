// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COACHING_RULES } from './availability.ts'
import { freeSlots, planExtraWeeks, weeklyStarts } from './slots.ts'

const at = (iso: string) => Date.parse(iso)
const BREAK_START = at('2026-12-30T00:00:00+07:00')
const BREAK_END = at('2027-01-02T00:00:00+07:00')
const inBreak = (iso: string) => at(iso) >= BREAK_START && at(iso) < BREAK_END

test('the New Year break covers 30 Dec 00:00 to 2 Jan 00:00, Bangkok time', () => {
  assert.ok(COACHING_RULES.timeOff.some(r => at(r.start) <= BREAK_START && at(r.end) >= BREAK_END))
})

test('no 30-minute or 1-hour session can start from 30 Dec to 1 Jan', () => {
  for (const now of ['2026-12-27T16:00:00+07:00', '2026-12-20T12:00:00+07:00']) {
    for (const durationMin of [30, 60]) {
      const { days, slots } = freeSlots({ now: new Date(now), durationMin, rules: COACHING_RULES, busy: [] })
      assert.ok(slots.length > 0, 'other days are still offered')
      assert.ok(!slots.some(inBreak), `${durationMin} min from ${now}: ${slots.filter(inBreak)}`)
      assert.ok(!days.some(d => d >= '2026-12-30' && d <= '2027-01-01'))
    }
  }
})

test('a Mastery Pack is not offered when any of its 4 weeks lands in the break', () => {
  // From 13 Dec, Friday packs starting 18 or 25 Dec would reach Fri 1 Jan.
  const { slots } = freeSlots({ now: new Date('2026-12-13T12:00:00+07:00'), durationMin: 60, rules: COACHING_RULES, busy: [], weeks: 4 })
  assert.ok(slots.length > 0)
  for (const s of slots) {
    const weeks = weeklyStarts(at(s), 4)
    assert.ok(!weeks.some(w => w + 60 * 60_000 > BREAK_START && w < BREAK_END), `${s} reaches the break`)
  }
})

test('"Add remaining weeks" skips a week that lands on Fri 1 Jan', () => {
  // A Friday pack whose first session was 25 Dec at 19:00: week 2 would be 1 Jan.
  const plan = planExtraWeeks({
    after: at('2026-12-25T19:00:00+07:00'), count: 3, durationMin: 60,
    rules: COACHING_RULES, busy: [],
  })
  assert.deepEqual(plan.hold, ['2027-01-08T19:00:00+07:00', '2027-01-15T19:00:00+07:00'])
  assert.ok(plan.skipped.some(x => x.start.startsWith('2027-01-01') && x.reason === 'time_off'))
})

test('Fridays open at 20:30: first start 20:30, last 1-hour start 22:00, last 30-minute start 22:30', () => {
  // Fri 8 Jan 2027, seen from Sun 27 Dec 2026 (past the New Year break).
  const now = new Date('2026-12-27T16:00:00+07:00')
  const fri = (slots: string[]) => slots.filter(s => s.startsWith('2027-01-08'))
  const hour = fri(freeSlots({ now, durationMin: 60, rules: COACHING_RULES, busy: [] }).slots)
  assert.deepEqual(hour, [
    '2027-01-08T20:30:00+07:00', '2027-01-08T21:00:00+07:00',
    '2027-01-08T21:30:00+07:00', '2027-01-08T22:00:00+07:00',
  ])
  const half = fri(freeSlots({ now, durationMin: 30, rules: COACHING_RULES, busy: [] }).slots)
  assert.equal(half[0], '2027-01-08T20:30:00+07:00')
  assert.equal(half.at(-1), '2027-01-08T22:30:00+07:00')
  assert.equal(half.length, 5)
})

test('a Friday Mastery Pack can start at 20:30 and keeps that time all 4 weeks', () => {
  const now = new Date('2026-12-27T16:00:00+07:00')
  const { slots } = freeSlots({ now, durationMin: 60, rules: COACHING_RULES, busy: [], weeks: 4 })
  assert.ok(slots.includes('2027-01-08T20:30:00+07:00'))
  assert.ok(!slots.some(s => s.startsWith('2027-01-08T19') || s.startsWith('2027-01-08T20:00')))
  const plan = planExtraWeeks({ after: at('2027-01-08T20:30:00+07:00'), count: 3, durationMin: 60, rules: COACHING_RULES, busy: [] })
  assert.deepEqual(plan.hold, ['2027-01-15T20:30:00+07:00', '2027-01-22T20:30:00+07:00', '2027-01-29T20:30:00+07:00'])
})

const OFF_START = at('2027-01-02T00:00:00+07:00')
const OFF_END = at('2027-01-04T00:00:00+07:00')
const inOff = (iso: string) => at(iso) >= OFF_START && at(iso) < OFF_END

test('Sat 2 and Sun 3 Jan 2027 are blocked, midnight to midnight Bangkok time', () => {
  assert.ok(COACHING_RULES.timeOff.some(r => at(r.start) <= OFF_START && at(r.end) >= OFF_END))
})

test('no 30-minute or 1-hour session can start on 2 or 3 Jan, other days still open', () => {
  for (const now of ['2027-01-02T15:15:00+07:00', '2026-12-28T12:00:00+07:00', '2026-12-20T12:00:00+07:00']) {
    for (const durationMin of [30, 60]) {
      const { days, slots } = freeSlots({ now: new Date(now), durationMin, rules: COACHING_RULES, busy: [] })
      assert.ok(slots.length > 0, 'other days are still offered')
      assert.ok(!slots.some(inOff), `${durationMin} min from ${now}: ${slots.filter(inOff)}`)
      assert.ok(!days.some(d => d === '2027-01-02' || d === '2027-01-03'))
    }
  }
})

test('the first day offered from now (Sat 2 Jan, 15:15) is Mon 4 Jan', () => {
  const { days } = freeSlots({ now: new Date('2027-01-02T15:15:00+07:00'), durationMin: 60, rules: COACHING_RULES, busy: [] })
  assert.equal(days[0], '2027-01-04')
})

test('a Mastery Pack is not offered when any of its 4 weeks lands on 2 or 3 Jan', () => {
  const { slots } = freeSlots({ now: new Date('2026-12-06T12:00:00+07:00'), durationMin: 60, rules: COACHING_RULES, busy: [], weeks: 4 })
  assert.ok(slots.length > 0)
  for (const s of slots) {
    const weeks = weeklyStarts(at(s), 4)
    assert.ok(!weeks.some(w => w + 60 * 60_000 > OFF_START && w < OFF_END), `${s} reaches 2 or 3 Jan`)
  }
})

test('"Add remaining weeks" skips weeks that land on Sat 2 or Sun 3 Jan', () => {
  const sat = planExtraWeeks({ after: at('2026-12-26T14:00:00+07:00'), count: 2, durationMin: 60, rules: COACHING_RULES, busy: [] })
  assert.ok(!sat.hold.some(inOff))
  assert.ok(sat.skipped.some(x => x.start.startsWith('2027-01-02') && x.reason === 'time_off'))
  const sun = planExtraWeeks({ after: at('2026-12-27T16:00:00+07:00'), count: 2, durationMin: 60, rules: COACHING_RULES, busy: [] })
  assert.ok(!sun.hold.some(inOff))
  assert.ok(sun.skipped.some(x => x.start.startsWith('2027-01-03') && x.reason === 'time_off'))
})
