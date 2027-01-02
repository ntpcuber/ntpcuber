import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  rememberWcaTrip, takeWcaTrip, wcaAccount, wcaLinkProblem, wcaProfileUrl, wcaSignInMessage, WCA_PROVIDER,
} from './account.ts'

const wca = (identity_data: Record<string, unknown> | null) => ({ provider: WCA_PROVIDER, identity_data })

test('wcaAccount: null without a WCA identity', () => {
  assert.equal(wcaAccount(undefined), null)
  assert.equal(wcaAccount([]), null)
  assert.equal(wcaAccount([{ provider: 'google', identity_data: { preferred_username: '2011MAHT02' } }]), null)
})

test('wcaAccount: reads the WCA ID and name among other identities', () => {
  assert.deepEqual(
    wcaAccount([{ provider: 'email' }, wca({ sub: '123', preferred_username: '2011MAHT02', name: 'A Cuber' })]),
    { wcaId: '2011MAHT02', name: 'A Cuber' },
  )
})

test('wcaAccount: linked, but no WCA ID yet', () => {
  assert.deepEqual(wcaAccount([wca({ sub: '123', name: 'New Cuber' })]), { wcaId: null, name: 'New Cuber' })
  assert.deepEqual(wcaAccount([wca(null)]), { wcaId: null, name: null })
})

test('wcaAccount: anything that is not a WCA ID is left out', () => {
  for (const bad of ['', '2011maht02', '2011MAHT02/..', 'https://x.test', 2011, null]) {
    assert.equal(wcaAccount([wca({ preferred_username: bad })])?.wcaId, null)
  }
})

test('wcaProfileUrl', () => {
  assert.equal(wcaProfileUrl('2011MAHT02'), 'https://www.worldcubeassociation.org/persons/2011MAHT02')
})

test('wcaLinkProblem: sorts the error texts', () => {
  assert.equal(wcaLinkProblem('Identity is already linked to another user'), 'taken')
  assert.equal(wcaLinkProblem('The resource owner or authorization server denied the request.'), 'cancelled')
  assert.equal(wcaLinkProblem('Manual linking is disabled'), 'not-set-up')
  assert.equal(wcaLinkProblem('Unsupported provider: provider is not enabled'), 'not-set-up')
  assert.equal(wcaLinkProblem('User must have at least 1 identity after unlinking'), 'only-sign-in')
  assert.equal(wcaLinkProblem('Something else'), 'failed')
})

test('trip note: read once, only for its own kind, and only while recent', () => {
  const data = new Map<string, string>()
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  assert.equal(takeWcaTrip('link', store, 1000), false)
  rememberWcaTrip('link', store, 1000)
  assert.equal(takeWcaTrip('sign-in', store, 2000), false)
  assert.equal(takeWcaTrip('link', store, 2000), true)
  assert.equal(takeWcaTrip('link', store, 2000), false)
  rememberWcaTrip('link', store, 1000)
  assert.equal(takeWcaTrip('link', store, 1000 + 16 * 60_000), false)
})

test('wcaSignInMessage: sorts the error texts', () => {
  const says = (error: string, re: RegExp) => assert.match(wcaSignInMessage(error), re)
  says('Unverified email with custom:wca. A confirmation email has been sent to your custom:wca email', /Almost there/)
  // The hook in supabase/migrations/20270102000000_wca_signup_hook.sql
  says('This WCA email already belongs to an existing account.', /already have an account/)
  // Supabase's own wordings for the same thing
  says('Unverified email with custom:wca already belongs to an existing account. Sign in to that account to link custom:wca', /already have an account/)
  says('Unverified email with custom:wca. Verify the email with custom:wca in order to sign in', /already have an account/)
  says('For security purposes, you can only request this after 30 seconds.', /already sent/)
  says('The resource owner or authorization server denied the request.', /cancelled/)
  says('Something else', /try again/)
})
