// lib/auth/recoveryLink.ts
// Reads what a Supabase email link put after the # in the address, e.g.
//   /login#access_token=…&type=recovery            (password reset link)
//   /login#error=access_denied&error_code=otp_expired&error_description=…
// Pure helper with no imports, so the unit tests (`npm test`) can run it.

export interface AuthLinkInfo {
  /** The page was opened from a password reset email. */
  recovery: boolean
  /** Supabase's reason when the link didn't work (e.g. it expired), else null. */
  error: string | null
}

export function readAuthLink(hash: string): AuthLinkInfo {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  const error = params.get('error_description') || params.get('error')
  return {
    recovery: !error && params.get('type') === 'recovery' && params.has('access_token'),
    error: error ? error.slice(0, 200) : null,
  }
}
