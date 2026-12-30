import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readAuthLink } from './recoveryLink.ts'

test('a password reset link is recognised', () => {
  assert.deepEqual(
    readAuthLink('#access_token=abc&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery'),
    { recovery: true, error: null },
  )
})

test('a sign-up confirmation or Google link is not a reset', () => {
  assert.equal(readAuthLink('#access_token=abc&type=signup').recovery, false)
  assert.equal(readAuthLink('#access_token=abc').recovery, false)
  assert.equal(readAuthLink('').recovery, false)
  assert.equal(readAuthLink('#type=recovery').recovery, false)   // no token
})

test('an expired link gives Supabase\'s reason', () => {
  assert.deepEqual(
    readAuthLink('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'),
    { recovery: false, error: 'Email link is invalid or has expired' },
  )
})
