// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { competitionTimeOff, parseUserCompetitions, registrationStatus, type Competition } from './competitions.ts'
import { freeSlots, planExtraWeeks, type SlotRules } from './slots.ts'

// Shape of https://www.worldcubeassociation.org/api/v0/users/<WCA ID>?upcoming_competitions=true&ongoing_competitions=true
// (trimmed from the real reply for 2011MAHT02, read Dec 24 2026).
const USER_REPLY = {
  user: { wca_id: '2011MAHT02' },
  upcoming_competitions: [{
    class: 'competition', id: 'SaimaFarewell2026', name: 'Saima Farewell 2026',
    start_date: '2026-12-26', end_date: '2026-12-26', country_iso2: 'TH', cancelled_at: null,
  }],
  ongoing_competitions: [],
}

const comp = (over: Partial<Competition> = {}): Competition => ({
  id: 'X2027', name: 'X 2027', startDate: '2027-01-09', endDate: '2027-01-10', countryIso2: 'TH', ...over,
})

test('reads competitions from the WCA user reply', () => {
  assert.deepEqual(parseUserCompetitions(USER_REPLY), [{
    id: 'SaimaFarewell2026', name: 'Saima Farewell 2026',
    startDate: '2026-12-26', endDate: '2026-12-26', countryIso2: 'TH',
  }])
})

test('includes ongoing competitions, once each', () => {
  const two = { start_date: '2027-01-09', end_date: '2027-01-10', country_iso2: 'th' }
  const comps = parseUserCompetitions({
    upcoming_competitions: [{ id: 'A', name: 'A', ...two }],
    ongoing_competitions: [{ id: 'B', name: 'B', ...two }, { id: 'A', name: 'A', ...two }],
  })
  assert.deepEqual(comps.map(c => c.id), ['A', 'B'])
  assert.equal(comps[0].countryIso2, 'TH')
})

test('leaves out cancelled competitions and bad dates', () => {
  const comps = parseUserCompetitions({
    upcoming_competitions: [
      { id: 'Cancelled', start_date: '2027-01-09', end_date: '2027-01-09', cancelled_at: '2026-12-01T00:00:00Z' },
      { id: 'NoDate' },
      { id: 'BadDate', start_date: '2027-02-30', end_date: '2027-02-30' },
      { id: 'Backwards', start_date: '2027-01-10', end_date: '2027-01-09' },
      { id: 'NoEnd', start_date: '2027-01-09' },
      null, 'junk',
    ],
  })
  assert.deepEqual(comps.map(c => [c.id, c.startDate, c.endDate]), [['NoEnd', '2027-01-09', '2027-01-09']])
})

test('a reply without competition lists is an error, an empty list is not', () => {
  assert.throws(() => parseUserCompetitions({ user: {} }))
  assert.throws(() => parseUserCompetitions(null))
  assert.throws(() => parseUserCompetitions('<html>'))
  assert.deepEqual(parseUserCompetitions({ upcoming_competitions: [] }), [])
})

test('reads the coach\'s registration status from the public WCIF', () => {
  const wcif = {
    persons: [
      { wcaId: '2019ABCD01', registration: { status: 'accepted' } },
      { wcaId: '2011MAHT02', registration: { status: 'accepted', isCompeting: true } },
    ],
  }
  assert.equal(registrationStatus(wcif, '2011MAHT02'), 'accepted')
  assert.equal(registrationStatus(wcif, '2011maht02'), 'accepted')
  assert.equal(registrationStatus({ persons: [{ wcaId: '2011MAHT02', registration: { status: 'pending' } }] }, '2011MAHT02'), 'pending')
  assert.equal(registrationStatus({ persons: [{ wcaId: '2011MAHT02', registration: null }] }, '2011MAHT02'), null)
  assert.equal(registrationStatus({ persons: [] }, '2011MAHT02'), null)
  assert.throws(() => registrationStatus({}, '2011MAHT02'))
})

test('blocks every competition day, midnight to midnight in Bangkok', () => {
  assert.deepEqual(competitionTimeOff([comp()]), [
    { start: '2027-01-09T00:00:00+07:00', end: '2027-01-11T00:00:00+07:00' },
  ])
  assert.deepEqual(competitionTimeOff([comp({ startDate: '2026-12-26', endDate: '2026-12-26' })]), [
    { start: '2026-12-26T00:00:00+07:00', end: '2026-12-27T00:00:00+07:00' },
  ])
})

test('travel days only apply to competitions outside Thailand', () => {
  const travel = { before: 1, after: 2 }
  assert.deepEqual(competitionTimeOff([comp(), comp({ countryIso2: 'SG' }), comp({ countryIso2: null })], travel), [
    { start: '2027-01-09T00:00:00+07:00', end: '2027-01-11T00:00:00+07:00' },
    { start: '2027-01-08T00:00:00+07:00', end: '2027-01-13T00:00:00+07:00' },
    { start: '2027-01-09T00:00:00+07:00', end: '2027-01-11T00:00:00+07:00' },
  ])
})

// ── With the slot rules ─────────────────────────────────────────────────────

const RULES: SlotRules = {
  weekly: [
    { weekday: 6, start: '14:00', end: '23:00' },   // Saturday
    { weekday: 0, start: '16:00', end: '23:00' },   // Sunday
  ],
  timeOff: [],
  stepMin: 30,
  bufferMin: 15,
  leadHours: 24,
  horizonDays: 21,
}
const NOW = new Date('2026-12-24T10:00:00+07:00')   // Thursday

test('no slots on a competition day; the next day is open', () => {
  const rules = { ...RULES, timeOff: competitionTimeOff(parseUserCompetitions(USER_REPLY)) }
  const { days, slots } = freeSlots({ now: NOW, durationMin: 60, rules, busy: [] })
  assert.ok(!slots.some(s => s.startsWith('2026-12-26')))
  assert.ok(!days.includes('2026-12-26'))
  assert.ok(slots.includes('2026-12-27T16:00:00+07:00'))
  assert.ok(slots.includes('2026-12-27T22:00:00+07:00'))
  assert.ok(slots.includes('2027-01-02T14:00:00+07:00'))
})

test('the last slot before midnight is free the evening before a competition', () => {
  // Saturday 9 – Sunday 10 Jan competition: Saturday 2 Jan 22:00–23:00 is fine.
  const rules = { ...RULES, timeOff: competitionTimeOff([comp()]) }
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules, busy: [] })
  assert.ok(slots.includes('2027-01-02T22:00:00+07:00'))
  assert.ok(!slots.some(s => s.startsWith('2027-01-09') || s.startsWith('2027-01-10')))
})

test('a Mastery Pack time is not offered when a later week falls on a competition', () => {
  // Competition Saturday 2 – Sunday 3 Jan.
  const rules = { ...RULES, timeOff: competitionTimeOff([comp({ startDate: '2027-01-02', endDate: '2027-01-03' })]) }
  const { slots } = freeSlots({ now: NOW, durationMin: 60, rules, busy: [], weeks: 4 })
  // Sat 26 Dec's second week is Sat 2 Jan; Sun 27 Dec's is Sun 3 Jan.
  assert.ok(!slots.includes('2026-12-26T14:00:00+07:00'))
  assert.ok(!slots.includes('2026-12-27T16:00:00+07:00'))
  // Packs starting after the competition are fine.
  assert.ok(slots.includes('2027-01-09T14:00:00+07:00'))
  assert.ok(slots.includes('2027-01-10T16:00:00+07:00'))
  // Single sessions on Sat 26 Dec are still offered.
  assert.ok(freeSlots({ now: NOW, durationMin: 60, rules, busy: [] }).slots.includes('2026-12-26T14:00:00+07:00'))
})

test('Add remaining weeks skips a competition week', () => {
  const plan = planExtraWeeks({
    after: Date.parse('2027-01-02T14:00:00+07:00'), count: 2, durationMin: 60,
    rules: { timeOff: competitionTimeOff([comp()]), bufferMin: 15 }, busy: [],
  })
  assert.deepEqual(plan.skipped, [{ start: '2027-01-09T14:00:00+07:00', reason: 'time_off' }])
  assert.deepEqual(plan.hold, ['2027-01-16T14:00:00+07:00'])
})
