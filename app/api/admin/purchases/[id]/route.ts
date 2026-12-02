// app/api/admin/purchases/[id]/route.ts
// Admin-only: revoke a course purchase.
import { NextResponse } from 'next/server'
import { requireAdmin, jsonError, UUID_RE } from '@/lib/server/adminAuth'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const { id } = await params
  if (!UUID_RE.test(id)) return jsonError('Invalid purchase id', 400)

  const { data, error: dbError } = await admin
    .from('course_purchases')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (dbError) return jsonError(dbError.message, 500)
  if (!data) return jsonError('Purchase not found', 404)
  return NextResponse.json(data)
}
