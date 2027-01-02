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

/** True when a new person only has to confirm their email: good news, not a failure. */
export function wcaNeedsConfirmation(error: string): boolean {
  return /confirmation email has been sent/i.test(error)
}

/** What /login says when "Continue with WCA" comes back with an error. */
export function wcaSignInMessage(error: string): string {
  if (wcaNeedsConfirmation(error)) {
    return 'Almost there! We sent a confirmation link to your WCA email. Open it to finish creating your account. You only need to do this once.'
  }
  if (/belongs to an existing account|verify the email with/i.test(error)) {
    return 'You already have an account here with your WCA email. Sign in with your password or Google, then link your WCA account on your dashboard. After that, you can sign in with the WCA.'
  }
  if (/only request this after|rate limit/i.test(error)) {
    return 'We already sent a confirmation link to your WCA email. Please check your inbox and spam folder, or try again in a few minutes.'
  }
  if (/denied/i.test(error)) return 'Signing in with the WCA was cancelled.'
  return 'Signing in with the WCA didn\u2019t work. Please try again, or use another way to sign in.'
}

// Linking and signing in both leave the site and come back to /dashboard, so a
// note in sessionStorage says what the result in the address is about.
export type WcaTrip = 'link' | 'sign-in'
const KEY = 'ntp:wcaTrip'
const MAX_AGE_MS = 15 * 60 * 1000

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStore(): Store | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage } catch { return null }
}

export function rememberWcaTrip(trip: WcaTrip, store = defaultStore(), now = Date.now()): void {
  try { store?.setItem(KEY, `${trip}:${now}`) } catch { /* storage blocked: no message on return */ }
}

/** True once, when the person has just come back from this kind of trip. */
export function takeWcaTrip(trip: WcaTrip, store = defaultStore(), now = Date.now()): boolean {
  try {
    const [kind, at] = (store?.getItem(KEY) ?? '').split(':')
    if (kind !== trip) return false
    store?.removeItem(KEY)
    const age = now - Number(at)
    return age >= 0 && age <= MAX_AGE_MS
  } catch {
    return false
  }
}
