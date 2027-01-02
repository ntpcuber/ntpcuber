// app/api/admin/users/route.ts
// Admin-only: looks up emails, names and linked WCA accounts in Supabase Auth
// for a list of user IDs.
import { NextResponse } from 'next/server'
import { displayName } from '@/lib/auth/displayName'
import { wcaAccount } from '@/lib/wca/account'
import { requireAdmin, readJsonObject, jsonError, UUID_RE } from '@/lib/server/adminAuth'

const MAX_IDS = 200

export async function POST(req: Request) {
  const { admin, error } = await requireAdmin(req)
  if (error) return error

  const body = await readJsonObject(req)
  const ids = body?.ids
  if (
    !Array.isArray(ids) ||
    ids.length > MAX_IDS ||
    !ids.every((id): id is string => typeof id === 'string' && UUID_RE.test(id))
  ) {
    return jsonError('ids must be an array of user UUIDs', 400)
  }

  const results = await Promise.allSettled(
    ids.map(id => admin.auth.admin.getUserById(id)),
  )

  const users = results.map((r, i) => {
    const u = r.status === 'fulfilled' ? r.value.data?.user : null
    return {
      id: ids[i],
      email: u?.email ?? '—',
      name: displayName(u?.user_metadata, u?.email) || '—',
      // null = nothing linked; undefined (left out of the JSON) = the lookup failed
      wca: u ? wcaAccount(u.identities) : undefined,
    }
  })

  return NextResponse.json(users)
}
