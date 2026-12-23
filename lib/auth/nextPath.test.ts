// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rememberNextForGoogle, safeNext, takeNextAfterGoogle } from './nextPath.ts'

function memoryStore() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    removeItem: (k: string) => { m.delete(k) },
    size: () => m.size,
  }
}

test('safeNext keeps paths on this site', () => {
  assert.equal(safeNext('/coaching'), '/coaching')
  assert.equal(safeNext('/coaching?x=1#book'), '/coaching?x=1#book')
  assert.equal(safeNext('/courses/3x3-beginner'), '/courses/3x3-beginner')
})

test('safeNext refuses other sites and tricks', () => {
  for (const v of ['https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'javascript:alert(1)', '', null, undefined]) {
    assert.equal(safeNext(v), null, String(v))
  }
})

test('Google sign-in returns to the remembered page once', () => {
  const store = memoryStore()
  rememberNextForGoogle('/coaching', store, 1_000)
  assert.equal(takeNextAfterGoogle(store, 2_000), '/coaching')
  assert.equal(takeNextAfterGoogle(store, 3_000), null)
})

test('an old or unsafe remembered page is ignored', () => {
  const store = memoryStore()
  rememberNextForGoogle('/coaching', store, 0)
  assert.equal(takeNextAfterGoogle(store, 16 * 60 * 1000), null)
  assert.equal(store.size(), 0)

  rememberNextForGoogle('https://evil.com', store, 0)
  assert.equal(store.size(), 0)

  store.setItem('ntp:nextAfterGoogle', JSON.stringify({ path: '//evil.com', at: 0 }))
  assert.equal(takeNextAfterGoogle(store, 1), null)
  store.setItem('ntp:nextAfterGoogle', 'not json')
  assert.equal(takeNextAfterGoogle(store, 1), null)
})

test('no next forgets an older remembered page', () => {
  const store = memoryStore()
  rememberNextForGoogle('/coaching', store, 0)
  rememberNextForGoogle(null, store, 1)
  assert.equal(takeNextAfterGoogle(store, 2), null)
})
