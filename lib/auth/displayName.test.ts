import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayName } from './displayName.ts'

test('displayName: own name first, then the WCA name, then the email', () => {
  assert.equal(displayName({ full_name: 'Typed', name: 'From WCA' }, 'a@x.test'), 'Typed')
  assert.equal(displayName({ full_name: ' ', name: 'From WCA' }, 'a@x.test'), 'From WCA')
  assert.equal(displayName({}, 'a@x.test'), 'a')
  assert.equal(displayName({}), '')
  assert.equal(displayName(undefined, null), '')
})
