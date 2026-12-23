// lib/auth/nextPath.ts
// Where to send someone after they sign in (the ?next= page on /login).
// Pure helpers with no imports, so the unit tests (`npm test`) can run them.

/**
 * Only a path on this site is allowed, so a link like
 * /login?next=https://other-site can't send people to another website.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null
  // Browsers treat "\" like "/" and drop tabs/newlines, so "/\evil.com" would leave the site.
  if (/[\\\s]/.test(value) || [...value].some(ch => ch.charCodeAt(0) < 32)) return null
  return value
}

// Google sign-in leaves the site and comes back to /dashboard (the address
// allowed in Supabase), so the page to return to waits in sessionStorage.
const KEY = 'ntp:nextAfterGoogle'
const MAX_AGE_MS = 15 * 60 * 1000

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStore(): Store | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage } catch { return null }
}

/** Before Google sign-in: remember the page to come back to (or forget an old one). */
export function rememberNextForGoogle(next: string | null | undefined, store = defaultStore(), now = Date.now()): void {
  if (!store) return
  try {
    const path = safeNext(next)
    if (path) store.setItem(KEY, JSON.stringify({ path, at: now }))
    else store.removeItem(KEY)
  } catch { /* storage blocked: Google sign-in just ends on the dashboard */ }
}

/** After Google sign-in: the remembered page, once, if it's recent and on this site. */
export function takeNextAfterGoogle(store = defaultStore(), now = Date.now()): string | null {
  if (!store) return null
  try {
    const raw = store.getItem(KEY)
    if (!raw) return null
    store.removeItem(KEY)
    const { path, at } = JSON.parse(raw) as { path?: unknown; at?: unknown }
    if (typeof at !== 'number' || now - at < 0 || now - at > MAX_AGE_MS) return null
    return safeNext(typeof path === 'string' ? path : null)
  } catch {
    return null
  }
}
