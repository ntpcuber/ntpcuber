// lib/server/adminAuth.ts
// Server-only helpers for /api/admin/* routes. Never import from client code:
// this uses the service-role key, which bypasses RLS.
import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function getAdminClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status })
}

/**
 * Verifies `Authorization: Bearer <access_token>` with Supabase Auth and
 * requires app_metadata.is_admin === true (only settable server-side).
 * Returns the service-role client on success, or an error response to return.
 */
export async function requireAdmin(
  req: Request,
): Promise<{ admin: SupabaseClient; error?: never } | { admin?: never; error: NextResponse }> {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return { error: jsonError('Unauthorized', 401) }

  const admin = getAdminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) return { error: jsonError('Unauthorized', 401) }

  if ((user.app_metadata as Record<string, unknown> | undefined)?.is_admin !== true) {
    return { error: jsonError('Forbidden', 403) }
  }
  return { admin }
}

/** Parses a JSON body; returns null if it isn't a JSON object. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null
  } catch {
    return null
  }
}
