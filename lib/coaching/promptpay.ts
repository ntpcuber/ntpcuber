// lib/coaching/promptpay.ts
// Builds the text inside a PromptPay QR (Thai QR Payment, EMVCo format).
//
// We used to get the QR image from promptpay.io. That service writes the last
// check code (CRC, tag 63) without its leading zero when the code starts with
// 0, e.g. "906" instead of "0906" for ฿1,290, and banks then refuse the QR.
// Building the text here lets us always write the code as 4 characters.

/** The PromptPay phone number that receives coaching payments. */
export const PROMPTPAY_PHONE = '0868545948'

/** One field: 2-digit id, 2-digit length, value. */
function field(id: string, value: string) {
  return id + String(value.length).padStart(2, '0') + value
}

/** CRC-16/CCITT-FALSE (poly 0x1021, start 0xFFFF), always 4 uppercase hex characters. */
export function crc16(text: string): string {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** 0868545948 → 0066868545948 (country code 66, 13 digits). */
function phoneTarget(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (!/^0\d{9}$/.test(digits)) throw new Error('PromptPay phone must be a 10-digit Thai number')
  return '0066' + digits.slice(1)
}

/** The full QR text for paying `amount` baht to `phone`. */
export function promptPayPayload(amount: number, phone: string = PROMPTPAY_PHONE): string {
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 10_000_000) {
    throw new Error('Amount must be a positive number of baht')
  }
  const merchant = field('00', 'A000000677010111') + field('01', phoneTarget(phone))
  const body =
    field('00', '01') +              // payload format version
    field('01', '12') +              // 12 = QR for one payment, with the amount filled in
    field('29', merchant) +          // PromptPay, paid to a phone number
    field('53', '764') +             // currency: Thai baht
    field('54', amount.toFixed(2)) + // amount, e.g. 1290.00
    field('58', 'TH') +              // country
    '6304'                           // CRC field id and length; the CRC covers these 4 characters too
  return body + crc16(body)
}

/** True when the last 4 characters are the right check code for the rest. */
export function hasValidCrc(payload: string): boolean {
  const m = payload.match(/^(.*6304)([0-9A-F]{4})$/)
  return m !== null && crc16(m[1]) === m[2]
}
