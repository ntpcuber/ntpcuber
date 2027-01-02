import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  rememberWcaLinking, takeWcaLinking, wcaAccount, wcaLinkProblem, wcaProfileUrl, WCA_PROVIDER,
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

test('linking note: read once, and only while recent', () => {
  const data = new Map<string, string>()
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  assert.equal(takeWcaLinking(store, 1000), false)
  rememberWcaLinking(store, 1000)
  assert.equal(takeWcaLinking(store, 2000), true)
  assert.equal(takeWcaLinking(store, 2000), false)
  rememberWcaLinking(store, 1000)
  assert.equal(takeWcaLinking(store, 1000 + 16 * 60_000), false)
})
