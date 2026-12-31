// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextSessionByBooking, shownNextSession } from './nextSession.ts'

const at = (s: string) => `${s}:00+07:00`
const row = (booking_id: string, start: string) => ({
  booking_id,
  starts_at: at(start),
  ends_at: new Date(Date.parse(at(start)) + 3_600_000).toISOString(),
})
// Thu 31 Dec 2026, 09:00 Bangkok: the Mon 28 Dec session of a pack is over.
const NOW = Date.parse(at('2026-12-31T09:00'))

test('a pack whose first week has passed: the next session is week 2', () => {
  const rows = [row('pack', '2027-01-11T20:00'), row('pack', '2026-12-28T20:00'), row('pack', '2027-01-04T20:00')]
  assert.deepEqual(nextSessionByBooking(rows, NOW), { pack: at('2027-01-04T20:00') })
})

test('a session under way still counts as the next one until it ends', () => {
  const now = Date.parse(at('2027-01-04T20:30'))
  assert.deepEqual(nextSessionByBooking([row('b', '2027-01-04T20:00'), row('b', '2027-01-11T20:00')], now), { b: at('2027-01-04T20:00') })
})

test('each booking gets its own next session; finished bookings get none', () => {
  const rows = [row('a', '2027-01-02T14:00'), row('b', '2026-12-27T20:00'), row('c', '2027-01-03T16:00')]
  assert.deepEqual(nextSessionByBooking(rows, NOW), { a: at('2027-01-02T14:00'), c: at('2027-01-03T16:00') })
})

test('shown time prefers the session list over the stale first session time', () => {
  assert.equal(shownNextSession('pack', at('2026-12-28T20:00'), { pack: at('2027-01-04T20:00') }, NOW), at('2027-01-04T20:00'))
})

test('a past session_at is never shown as the next session', () => {
  assert.equal(shownNextSession('pack', at('2026-12-28T20:00'), {}, NOW), null)
  assert.equal(shownNextSession('pack', at('2026-12-28T20:00'), null, NOW), null)
})

test('a future session_at is shown when the session list has nothing (older bookings, or the list failed)', () => {
  assert.equal(shownNextSession('x', at('2027-01-02T14:00'), {}, NOW), at('2027-01-02T14:00'))
  assert.equal(shownNextSession('x', at('2027-01-02T14:00'), null, NOW), at('2027-01-02T14:00'))
  assert.equal(shownNextSession('x', null, null, NOW), null)
})
