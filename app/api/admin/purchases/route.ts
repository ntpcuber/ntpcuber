// app/api/admin/purchases/route.ts
// Admin-only: grant a course to the account that made bookings with a given email.
import { NextResponse } from 'next/server'
import { requireAdmin, readJsonObject, jsonError } from '@/lib/server/adminAuth'
import { emailLikePattern } from '@/lib/auth/emailMatch'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: Request) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const body = await readJsonObject(req)
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : ''
  const rawAmount = body?.amount_thb

  if (!EMAIL_RE.test(email)) return jsonError('A valid email is required', 400)
  if (!SLUG_RE.test(slug)) return jsonError('Course slug must be lowercase letters, numbers and dashes', 400)

  let amount_thb: number | null = null
  if (rawAmount !== null && rawAmount !== undefined && rawAmount !== '') {
    const n = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount)
    if (!Number.isInteger(n) || n < 0) return jsonError('Amount must be a whole number of baht', 400)
    amount_thb = n
  }

  // Find the account linked to a booking with this email. Students type their email
  // on the booking form, so "Name@Gmail.com" and "name@gmail.com" must both match.
  const pattern = emailLikePattern(email)
  const byEmail = admin.from('coaching_bookings').select('user_id')
  const { data: match, error: lookupError } = await (pattern ? byEmail.ilike('email', pattern) : byEmail.eq('email', email))
    .not('user_id', 'is', null)
    .limit(1)
    .maybeSingle()
  if (lookupError) return jsonError(lookupError.message, 500)
  if (!match?.user_id) return jsonError('No account found for that email.', 404)

  const { data, error: insertError } = await admin
    .from('course_purchases')
    .insert({ user_id: match.user_id, course_slug: slug, amount_thb })
    .select('id')
    .single()

  if (insertError) {
    if (insertError.code === '23505') return jsonError('User already has this course.', 409)
    return jsonError(insertError.message, 500)
  }
  return NextResponse.json(data, { status: 201 })
}
