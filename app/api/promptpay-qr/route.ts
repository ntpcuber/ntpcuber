// app/api/promptpay-qr/route.ts
// The payment QR on the booking page, e.g. GET /api/promptpay-qr?amount=1290
// Returns a PNG. Only amounts that are (or were, or will be) a coaching price are drawn.
import { toBuffer } from 'qrcode'
import { NextResponse } from 'next/server'
import { allPriceAmounts } from '@/lib/coaching/pricing'
import { promptPayPayload } from '@/lib/coaching/promptpay'

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('amount') ?? ''
  const amount = /^\d{1,7}$/.test(raw) ? Number(raw) : NaN
  if (!allPriceAmounts().includes(amount)) return NextResponse.json({ error: 'Unknown amount' }, { status: 400 })

  const png = await toBuffer(promptPayPayload(amount), {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
  })
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
