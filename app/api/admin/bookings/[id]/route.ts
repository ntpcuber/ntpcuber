// app/api/admin/bookings/[id]/route.ts
// Admin-only: change a coaching booking's status.
import { NextResponse } from 'next/server'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'] as const
type Status = typeof STATUSES[number]

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid booking id', 400)

  const body = await readJsonObject(req)
  const status = body?.status
  if (typeof status !== 'string' || !STATUSES.includes(status as Status)) {
    return jsonError(`status must be one of: ${STATUSES.join(', ')}`, 400)
  }

  const { data, error: dbError } = await admin
    .from('coaching_bookings')
    .update({ status })
    .eq('id', id)
    .select('id, status')
    .maybeSingle()

  if (dbError) return jsonError(dbError.message, 500)
  if (!data) return jsonError('Booking not found', 404)
  return NextResponse.json(data)
}
