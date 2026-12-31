import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emailLikePattern } from './emailMatch.ts'

test('plain addresses are left as they are', () => {
  assert.equal(emailLikePattern('Name@Gmail.com'), 'Name@Gmail.com')
})

test('LIKE wildcards are escaped, so they only match themselves', () => {
  assert.equal(emailLikePattern('first_last@mail.com'), 'first\\_last@mail.com')
  assert.equal(emailLikePattern('a%b@mail.com'), 'a\\%b@mail.com')
  assert.equal(emailLikePattern('a\\b@mail.com'), 'a\\\\b@mail.com')
})

test('an address with * gets no pattern (PostgREST has no escape for it)', () => {
  assert.equal(emailLikePattern('a*b@mail.com'), null)
})
