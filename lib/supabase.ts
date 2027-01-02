import { createClient } from '@supabase/supabase-js'
import { readAuthLink, type AuthLinkInfo } from '@/lib/auth/recoveryLink'
import { WCA_PROVIDER } from '@/lib/wca/account'

// Read the email link's #… before the client below reads it and clears it, so
// /login can tell a password reset link apart from an ordinary sign-in.
let authLink: AuthLinkInfo | null =
  typeof window !== 'undefined' ? readAuthLink(window.location.hash) : null

/** What the email link that opened this page said, or null. */
export function authLinkOnLoad(): AuthLinkInfo | null {
  return authLink
}

/** Once the link has been dealt with (e.g. the new password is saved). */
export function forgetAuthLink(): void {
  authLink = null
}

const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnon, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  }
})

// ── Auth helpers (mirrors auth.js) ──────────────────────────

export async function signUp(email: string, password: string, fullName: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/dashboard`,
    },
  })
  if (error) throw error
  return data
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/dashboard` },
  })
  if (error) throw error
}

/** WCA sign-in and linking are hidden until this is set to "on" (see README, "WCA sign-in and linking"). */
export const WCA_LINKING_ON = process.env.NEXT_PUBLIC_WCA_LINKING === 'on'

export async function signInWithWca() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: WCA_PROVIDER,
    options: { redirectTo: `${window.location.origin}/dashboard`, scopes: 'openid profile email' },
  })
  if (error) throw error
}

/** Sends the signed-in student to the WCA to link their account, then back to /dashboard. */
export async function linkWca() {
  const { error } = await supabase.auth.linkIdentity({
    provider: WCA_PROVIDER,
    options: { redirectTo: `${window.location.origin}/dashboard`, scopes: 'openid profile email' },
  })
  if (error) throw error
}

/** Sets a new password for the signed-in account (after a password reset link). */
export async function setNewPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function getUser() {
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

export async function hasCourse(courseSlug: string): Promise<boolean> {
  const user = await getUser()
  if (!user) return false
  const { data, error } = await supabase
    .from('course_purchases')
    .select('id')
    .eq('user_id', user.id)
    .eq('course_slug', courseSlug)
    .maybeSingle()
  return !error && data !== null
}
