// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REVIEW_COMMENT_MAX, displayName, isReviewStatus, isReviewToken, isReviewable, parseReviewInput, reviewLinkAction, reviewableSessions,
  sessionToRequest, sessionsDone,
} from './rules.ts'

test('sessions done: completed counts all, pending none, otherwise the counter', () => {
  assert.equal(sessionsDone('completed', 0, 1), 1)
  assert.equal(sessionsDone('completed', 2, 4), 4)
  assert.equal(sessionsDone('pending', 3, 4), 0)
  assert.equal(sessionsDone('ongoing', 2, 4), 2)
  assert.equal(sessionsDone('confirmed', 0, 1), 0)
  assert.equal(sessionsDone('cancelled', 2, 4), 2)
  assert.equal(sessionsDone('ongoing', 9, 4), 4)
  assert.equal(sessionsDone('ongoing', -1, 4), 0)
  assert.equal(sessionsDone('ongoing', null, 4), 0)
})

test('a review is asked once per booking: a pack only after its last session', () => {
  // Mastery Pack counter + before the end: no email
  assert.equal(sessionToRequest({ status: 'confirmed', used: 0 }, { status: 'ongoing', used: 1 }, 4), null)
  assert.equal(sessionToRequest({ status: 'ongoing', used: 2 }, { status: 'ongoing', used: 3 }, 4), null)
  // Last session ticked (the counter also sets Completed): one email, for the whole pack
  assert.equal(sessionToRequest({ status: 'ongoing', used: 3 }, { status: 'completed', used: 4 }, 4), 4)
  // Counter reaches 4 while still Ongoing
  assert.equal(sessionToRequest({ status: 'ongoing', used: 3 }, { status: 'ongoing', used: 4 }, 4), 4)
  // Pack set to Completed in the dropdown from 2 done: one email
  assert.equal(sessionToRequest({ status: 'ongoing', used: 2 }, { status: 'completed', used: 2 }, 4), 4)
  // 1-hour session set to Completed in the dropdown
  assert.equal(sessionToRequest({ status: 'confirmed', used: 0 }, { status: 'completed', used: 0 }, 1), 1)
  // 1-hour session counter ticked
  assert.equal(sessionToRequest({ status: 'confirmed', used: 0 }, { status: 'confirmed', used: 1 }, 1), 1)
})

test('reviewable sessions: one per booking', () => {
  assert.deepEqual(reviewableSessions('ongoing', 3, 4), [])
  assert.deepEqual(reviewableSessions('ongoing', 4, 4), [4])
  assert.deepEqual(reviewableSessions('completed', 1, 4), [4])
  assert.deepEqual(reviewableSessions('confirmed', 0, 1), [])
  assert.deepEqual(reviewableSessions('completed', 0, 1), [1])
  assert.deepEqual(reviewableSessions('pending', 4, 4), [])
  assert.ok(isReviewable(4, 'completed', 4, 4))
  assert.ok(!isReviewable(2, 'completed', 4, 4))
  assert.ok(!isReviewable(4, 'ongoing', 3, 4))
  assert.ok(isReviewable(1, 'completed', 0, 1))
})

test('no review is asked when nothing new was done', () => {
  assert.equal(sessionToRequest({ status: 'ongoing', used: 3 }, { status: 'ongoing', used: 2 }, 4), null)
  assert.equal(sessionToRequest({ status: 'completed', used: 0 }, { status: 'completed', used: 0 }, 1), null)
  assert.equal(sessionToRequest({ status: 'pending', used: 0 }, { status: 'confirmed', used: 0 }, 1), null)
  assert.equal(sessionToRequest({ status: 'confirmed', used: 0 }, { status: 'cancelled', used: 0 }, 1), null)
  assert.equal(sessionToRequest({ status: 'completed', used: 4 }, { status: 'ongoing', used: 3 }, 4), null)
  // Completed → cancelled must not ask
  assert.equal(sessionToRequest({ status: 'ongoing', used: 1 }, { status: 'cancelled', used: 1 }, 4), null)
})

test('display names: first name and last initial', () => {
  assert.equal(displayName('Pornpat Wongsawat'), 'Pornpat W.')
  assert.equal(displayName('  achira   sukjai '), 'achira S.')
  assert.equal(displayName('Naboon'), 'Naboon')
  assert.equal(displayName('Mary Anne Smith'), 'Mary S.')
  assert.equal(displayName('พรพัฒน์ วงศ์สวัสดิ์'), 'พรพัฒน์ ว.')
  assert.equal(displayName('สมชาย เกียรติศักดิ์'), 'สมชาย ก.')
  assert.equal(displayName(''), '')
  assert.equal(displayName(null), '')
})

test('a valid review is cleaned up', () => {
  const r = parseReviewInput({ rating: 5, comment: '  Great session!\r\n\r\n\r\nThanks a lot  ', showName: true })
  assert.deepEqual(r, { ok: true, review: { rating: 5, comment: 'Great session!\n\nThanks a lot', showName: true } })
  const th = parseReviewInput({ rating: 4, comment: 'สอนเข้าใจง่ายมากครับ', showName: false })
  assert.equal(th.ok, true)
})

test('bad reviews are refused with the reason', () => {
  assert.deepEqual(parseReviewInput({ rating: 0, comment: 'Great session!', showName: true }), { ok: false, error: 'rating' })
  assert.deepEqual(parseReviewInput({ rating: 4.5, comment: 'Great session!', showName: true }), { ok: false, error: 'rating' })
  assert.deepEqual(parseReviewInput({ rating: '5', comment: 'Great session!', showName: true }), { ok: false, error: 'rating' })
  assert.deepEqual(parseReviewInput({ rating: 5, comment: 'Good', showName: true }), { ok: false, error: 'comment_short' })
  assert.deepEqual(parseReviewInput({ rating: 5, showName: true }), { ok: false, error: 'comment_short' })
  assert.deepEqual(parseReviewInput({ rating: 5, comment: 'x'.repeat(REVIEW_COMMENT_MAX + 1), showName: true }), { ok: false, error: 'comment_long' })
  assert.deepEqual(parseReviewInput({ rating: 5, comment: 'Great session!' }), { ok: false, error: 'show_name' })
})

test('review codes and statuses', () => {
  assert.ok(isReviewToken('abcdefghijklmnopqrstuvwxyz012345'))
  assert.ok(isReviewToken('ABCD_EFGH-ijklmnopqrstuvwxyz0123'))
  assert.ok(!isReviewToken('short'))
  assert.ok(!isReviewToken('abcdefghijklmnopqrstuvwxyz01234/'))
  assert.ok(!isReviewToken(null))
  assert.ok(isReviewStatus('approved'))
  assert.ok(!isReviewStatus('deleted'))
})

test('send review link: only for what can be reviewed, once', () => {
  // A finished 1-hour session, never asked
  assert.equal(reviewLinkAction(1, [1], null), 'send')
  // A finished pack: only the whole-pack review (saved as session 4)
  assert.equal(reviewLinkAction(4, [4], undefined), 'send')
  assert.equal(reviewLinkAction(2, [4], null), 'not_done')
  // A pack still running: nothing yet
  assert.equal(reviewLinkAction(4, [], null), 'not_done')
  assert.equal(reviewLinkAction(1, [], null), 'not_done')
  // Asked before but not written: a new link
  assert.equal(reviewLinkAction(1, [1], 'requested'), 'resend')
  // Already written, whatever happened to it
  assert.equal(reviewLinkAction(4, [4], 'pending'), 'reviewed')
  assert.equal(reviewLinkAction(1, [1], 'approved'), 'reviewed')
  assert.equal(reviewLinkAction(1, [1], 'hidden'), 'reviewed')
})
