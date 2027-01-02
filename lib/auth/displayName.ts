// lib/auth/displayName.ts
// The name an account goes by. Pure helper with no imports, so the unit tests
// (`npm test`) can run it.

/**
 * full_name is what people type here (or Google sends); a WCA sign-up only has
 * name. Empty when there is neither, unless `email` gives something to show.
 */
export function displayName(metadata: Record<string, unknown> | null | undefined, email?: string | null): string {
  for (const value of [metadata?.full_name, metadata?.name]) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return email?.split('@')[0] ?? ''
}
