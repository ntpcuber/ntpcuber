// lib/wca/account.ts
// A student's linked WCA account, read from their Supabase identities.
// Pure helpers with no imports, so the unit tests (`npm test`) can run them.

/** The custom provider's identifier in Supabase (Authentication → Providers). */
export const WCA_PROVIDER = 'custom:wca'

/** e.g. 2011MAHT02: the year, four letters, two digits. */
const WCA_ID_RE = /^\d{4}[A-Z]{4}\d{2}$/

export interface WcaAccount {
  /** null when the person has a WCA account but hasn't competed yet. */
  wcaId: string | null
  name: string | null
}

interface IdentityLike {
  provider: string
  identity_data?: Record<string, unknown> | null
}

/**
 * The linked WCA account, or null when none is linked. Reads only the identity
 * that the WCA sign-in wrote, never user_metadata, which users can edit.
 */
export function wcaAccount(identities: readonly IdentityLike[] | null | undefined): WcaAccount | null {
  const identity = identities?.find(i => i.provider === WCA_PROVIDER)
  if (!identity) return null
  const { preferred_username: id, name } = identity.identity_data ?? {}
  return {
    wcaId: typeof id === 'string' && WCA_ID_RE.test(id) ? id : null,
    name: typeof name === 'string' && name.trim() ? name.trim() : null,
  }
}

export function wcaProfileUrl(wcaId: string): string {
  return `https://www.worldcubeassociation.org/persons/${encodeURIComponent(wcaId)}`
}

export type WcaLinkProblem = 'cancelled' | 'taken' | 'not-set-up' | 'only-sign-in' | 'failed'

/** Sorts Supabase's (or the WCA's) error text into the messages the card shows. */
export function wcaLinkProblem(message: string): WcaLinkProblem {
  if (/already linked/i.test(message)) return 'taken'
  if (/denied/i.test(message)) return 'cancelled'
  if (/manual linking is disabled|provider.*(not enabled|not found|could not be found)|unsupported provider/i.test(message)) return 'not-set-up'
  if (/at least 1 identity/i.test(message)) return 'only-sign-in'
  return 'failed'
}

// Linking leaves the site and comes back to /dashboard, so a note in
// sessionStorage tells the dashboard that the result is about the WCA.
const KEY = 'ntp:wcaLinking'
const MAX_AGE_MS = 15 * 60 * 1000

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStore(): Store | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage } catch { return null }
}

export function rememberWcaLinking(store = defaultStore(), now = Date.now()): void {
  try { store?.setItem(KEY, String(now)) } catch { /* storage blocked: no message on return */ }
}

/** True once, when the person has just come back from linking. */
export function takeWcaLinking(store = defaultStore(), now = Date.now()): boolean {
  try {
    const at = store?.getItem(KEY)
    if (!at) return false
    store?.removeItem(KEY)
    const age = now - Number(at)
    return age >= 0 && age <= MAX_AGE_MS
  } catch {
    return false
  }
}
