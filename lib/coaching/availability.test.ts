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
