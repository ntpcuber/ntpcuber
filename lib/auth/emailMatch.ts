// lib/auth/emailMatch.ts
// Matching an email typed by a student against the database, ignoring capitals.

/**
 * An ILIKE pattern that matches `email` exactly, ignoring capitals, or null
 * when that can't be done safely. The LIKE wildcards % and _ (and the
 * backslash) are escaped. PostgREST also reads * as a wildcard and has no
 * escape for it, so an address with * gets null: the caller then matches it
 * exactly instead.
 */
export function emailLikePattern(email: string): string | null {
  if (email.includes('*')) return null
  return email.replace(/[\\%_]/g, c => '\\' + c)
}
