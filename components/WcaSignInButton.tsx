'use client'

import { useEffect, useState } from 'react'
import { signInWithWca } from '@/lib/supabase'
import { rememberNextForGoogle } from '@/lib/auth/nextPath'
import { rememberWcaTrip } from '@/lib/wca/account'

/** "Continue with WCA" on /login. Errors come back to the login page itself. */
export default function WcaSignInButton({ next, onError }: {
  next: string | null
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)

  // The browser's Back button can restore this page with the button still waiting.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false) }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  async function go() {
    setBusy(true)
    // Like Google, the WCA brings people back to /dashboard, which sends them on.
    rememberNextForGoogle(next)
    rememberWcaTrip('sign-in')
    try {
      await signInWithWca()
    } catch {
      onError('Could not open the WCA. Please try again.')
      setBusy(false)
    }
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={go} disabled={busy}
        className="w-full flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-300 dark:border-neutral-700 py-3 rounded-xl text-sm font-semibold transition active:scale-95 disabled:opacity-60">
        {/* eslint-disable-next-line @next/next/no-img-element -- small SVG, nothing to optimise */}
        <img src="https://thailandcube.vercel.app/img/wca.svg" className="w-4 h-4" alt="" />
        {busy ? 'Opening the WCA…' : 'Continue with WCA'}
      </button>
      <p className="mt-3 text-center text-xs text-neutral-600 dark:text-neutral-400">
        Already have an account here? Sign in the usual way first, then link your WCA account on your dashboard.
      </p>
    </div>
  )
}
