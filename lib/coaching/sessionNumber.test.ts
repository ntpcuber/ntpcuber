// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionNumber, type NumberedSession } from './sessionNumber.ts'

const NOW = Date.parse('2026-12-21T12:00:00+07:00')
const s = (id: string, start: string, status = 'scheduled'): NumberedSession => ({
  id, status,
  starts_at: `${start}:00+07:00`,
  ends_at: new Date(Date.parse(`${start}:00+07:00`) + 3_600_000).toISOString(),
})

test('a pack with all 4 weeks saved is numbered 1 to 4 before any is done', () => {
  const all = [s('a', '2026-12-26T14:00'), s('b', '2027-01-02T14:00'), s('c', '2027-01-09T14:00'), s('d', '2027-01-16T14:00')]
  assert.deepEqual(all.map(x => sessionNumber(x, all, 0, 4, NOW)), [1, 2, 3, 4])
})

test('an older pack with one past time saved: the next session after 3 done is 4/4', () => {
  // The case from the 2x2 pack: only one earlier time was ever saved.
  const all = [s('old', '2026-12-04T20:00'), s('new', '2026-12-27T20:00')]
  assert.equal(sessionNumber(all[1], all, 3, 4, NOW), 4)
})

test('the counter lagging behind does not lower the number', () => {
  // Weeks 1 and 2 are over but only 1 is ticked off: week 3 stays 3.
  const all = [s('a', '2026-12-07T20:00'), s('b', '2026-12-14T20:00'), s('c', '2026-12-28T20:00'), s('d', '2027-01-04T20:00')]
  assert.equal(sessionNumber(all[2], all, 1, 4, NOW), 3)
  assert.equal(sessionNumber(all[3], all, 1, 4, NOW), 4)
})

test('cancelled sessions are not counted', () => {
  const all = [s('x', '2026-12-26T14:00', 'cancelled'), s('a', '2026-12-27T14:00'), s('b', '2027-01-03T14:00')]
  assert.equal(sessionNumber(all[1], all, 0, 4, NOW), 1)
  assert.equal(sessionNumber(all[2], all, 0, 4, NOW), 2)
})

test('never above the total, never below 1', () => {
  const all = [s('a', '2026-12-27T14:00')]
  assert.equal(sessionNumber(all[0], all, 9, 4, NOW), 4)
  assert.equal(sessionNumber(all[0], all, 0, 1, NOW), 1)
  assert.equal(sessionNumber(all[0], all, -2, 4, NOW), 1)
})

test('rows in any order are sorted by start time', () => {
  const all = [s('d', '2027-01-16T14:00'), s('a', '2026-12-26T14:00'), s('c', '2027-01-09T14:00'), s('b', '2027-01-02T14:00')]
  assert.equal(sessionNumber(all[0], all, 0, 4, NOW), 4)
  assert.equal(sessionNumber(all[1], all, 0, 4, NOW), 1)
})
