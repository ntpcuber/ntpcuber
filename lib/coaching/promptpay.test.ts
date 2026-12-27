// Run with `npm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crc16, hasValidCrc, promptPayPayload, PROMPTPAY_PHONE } from './promptpay.ts'
import { allPriceAmounts } from './pricing.ts'

test('crc16 matches the standard CRC-16/CCITT-FALSE check value', () => {
  assert.equal(crc16('123456789'), '29B1')
})

test('the ฿1,290 code that promptpay.io wrote as "906" is really 0906', () => {
  // Text read from the QR that banks refused; promptpay.io ended it with "6304906".
  const body = '00020101021129370016A000000677010111011300668685459485802TH54071290.0053037646304'
  assert.equal(crc16(body), '0906')
})

test('the static QR image already on the site checks out (6F93)', () => {
  const qr = '00020101021129390016A000000677010111031500499901277420353037645802TH63046F93'
  assert.ok(hasValidCrc(qr))
  assert.equal(crc16(qr.slice(0, -4)), '6F93')
})

test('the ฿1,290 Mastery Pack QR text, field by field', () => {
  // C837 checked separately with Python's binascii.crc_hqx(text, 0xFFFF).
  assert.equal(
    promptPayPayload(1290),
    '000201' +                                                  // format version 01
    '010212' +                                                  // one-time QR with amount
    '2937' + '0016A000000677010111' + '01130066868545948' +     // PromptPay to 086-854-5948
    '5303764' +                                                 // baht
    '54071290.00' +                                             // ฿1,290.00
    '5802TH' +                                                  // Thailand
    '6304C837',                                                 // check code, 4 characters
  )
})

test('the ฿240 30-minute session gets a 4-character code too (0E30 from promptpay.io\'s layout)', () => {
  const body = '00020101021129370016A000000677010111011300668685459485802TH5406240.0053037646304'
  assert.equal(crc16(body), '0E30')
  const ours = promptPayPayload(240)
  assert.match(ours, /6304[0-9A-F]{4}$/)
  assert.ok(hasValidCrc(ours))
})

test('every price in every period makes a QR text with a valid 4-character code', () => {
  const amounts = allPriceAmounts()
  assert.ok(amounts.length >= 10, 'expected all current, promo and January prices')
  for (const a of [240, 1290, 1550, 1800]) assert.ok(amounts.includes(a), `missing ${a}`)
  for (const amount of amounts) {
    const p = promptPayPayload(amount)
    assert.match(p, /^000201010212/, `${amount}: header`)
    assert.ok(p.includes('01130066868545948'), `${amount}: phone`)
    assert.ok(p.includes('54' + String(amount.toFixed(2).length).padStart(2, '0') + amount.toFixed(2)), `${amount}: amount`)
    assert.match(p, /6304[0-9A-F]{4}$/, `${amount}: code is 4 characters`)
    assert.ok(hasValidCrc(p), `${amount}: code is right`)
  }
})

test('codes that start with 0 keep their 0 (all 4-digit codes below 0x1000)', () => {
  // Try many amounts so some land on codes starting with 0, like 1290 did.
  let leadingZero = 0
  for (let amount = 1; amount <= 5000; amount++) {
    const p = promptPayPayload(amount)
    const code = p.slice(-4)
    assert.equal(code.length, 4)
    if (code.startsWith('0')) leadingZero++
    assert.ok(hasValidCrc(p))
  }
  assert.ok(leadingZero > 0)
})

test('bad amounts and phone numbers are refused', () => {
  assert.throws(() => promptPayPayload(0))
  assert.throws(() => promptPayPayload(-5))
  assert.throws(() => promptPayPayload(NaN))
  assert.throws(() => promptPayPayload(100, '12345'))
  assert.equal(PROMPTPAY_PHONE, '0868545948')
})
