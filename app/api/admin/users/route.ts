// app/api/admin/users/route.ts
// Admin-only: looks up emails/names in Supabase Auth for a list of user IDs.
// The caller must send `Authorization: Bearer <access_token>` of a user whose
// app_metadata.is_admin is true (app_metadata can only be set server-side).
import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_IDS = 200

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!, // never expose this client-side
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

export async function POST(req: Request) {
  const adminClient = getAdminClient()

  // 1. Authenticate: verify the access token with Supabase Auth (not just decode it).
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const { data: { user }, error: authError } = await adminClient.auth.getUser(token)
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // 2. Authorize: admins only.
  if ((user.app_metadata as Record<string, unknown> | undefined)?.is_admin !== true) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 3. Validate input.
  let ids: unknown
  try {
    ({ ids } = await req.json() as { ids?: unknown })
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  if (
    !Array.isArray(ids) ||
    ids.length > MAX_IDS ||
    !ids.every((id): id is string => typeof id === 'string' && UUID_RE.test(id))
  ) {
    return NextResponse.json({ error: 'ids must be an array of user UUIDs' }, { status: 400 })
  }

  // 4. Look up users.
  const results = await Promise.allSettled(
    ids.map(id => adminClient.auth.admin.getUserById(id)),
  )

  const users = results.map((r, i) => {
    const u = r.status === 'fulfilled' ? r.value.data?.user : null
    return {
      id: ids[i],
      email: u?.email ?? '—',
      name: u?.user_metadata?.full_name ?? u?.email?.split('@')[0] ?? '—',
    }
  })

  return NextResponse.json(users)
}
