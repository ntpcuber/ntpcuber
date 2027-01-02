'use client'

import { useEffect, useState } from 'react'
import type { UserIdentity } from '@supabase/supabase-js'
import { authLinkOnLoad, forgetAuthLink, getUser, linkWca, supabase } from '@/lib/supabase'
import { rememberNextForGoogle } from '@/lib/auth/nextPath'
import {
  rememberWcaTrip, takeWcaTrip, wcaAccount, wcaLinkProblem, wcaProfileUrl, WCA_PROVIDER, type WcaLinkProblem,
} from '@/lib/wca/account'

const T = {
  en: {
    title: 'WCA account',
    intro: 'Link your WCA account so your coach can see your official results before a session. We only ask for your name, email and WCA ID.',
    link: 'Link WCA account',
    opening: 'Opening the WCA…',
    linked: 'Linked',
    noId: 'No WCA ID yet. You get one at your first competition. After that, sign in with the WCA once to show it here.',
    unlink: 'Unlink',
    unlinking: 'Unlinking…',
    confirmUnlink: 'Unlink your WCA account? Your bookings and courses stay as they are.',
    doneLink: 'Your WCA account is linked ✓',
    doneUnlink: 'Your WCA account is unlinked.',
    problems: {
      cancelled: 'Linking was cancelled. Nothing was changed.',
      taken: 'That WCA account is already linked to another account on this site. Sign in to that one, or contact your coach.',
      'not-set-up': 'WCA linking isn’t available right now. Please try again later.',
      'only-sign-in': 'The WCA is your only way to sign in, so it can’t be unlinked.',
      failed: 'That didn’t work. Please try again.',
    },
  },
  th: {
    title: 'บัญชี WCA',
    intro: 'เชื่อมบัญชี WCA เพื่อให้โค้ชดูผลการแข่งขันทางการของคุณก่อนเรียนได้ เราขอเพียงชื่อ อีเมล และ WCA ID เท่านั้น',
    link: 'เชื่อมบัญชี WCA',
    opening: 'กำลังเปิดเว็บ WCA…',
    linked: 'เชื่อมแล้ว',
    noId: 'ยังไม่มี WCA ID คุณจะได้รับเมื่อแข่งครั้งแรก หลังจากนั้นให้เข้าสู่ระบบด้วย WCA หนึ่งครั้งเพื่อแสดงที่นี่',
    unlink: 'ยกเลิกการเชื่อม',
    unlinking: 'กำลังยกเลิก…',
    confirmUnlink: 'ยกเลิกการเชื่อมบัญชี WCA ใช่ไหม? การจองและคอร์สของคุณจะยังอยู่เหมือนเดิม',
    doneLink: 'เชื่อมบัญชี WCA แล้ว ✓',
    doneUnlink: 'ยกเลิกการเชื่อมบัญชี WCA แล้ว',
    problems: {
      cancelled: 'ยกเลิกการเชื่อมแล้ว ไม่มีอะไรเปลี่ยนแปลง',
      taken: 'บัญชี WCA นี้เชื่อมกับบัญชีอื่นบนเว็บไซต์นี้แล้ว กรุณาเข้าสู่ระบบด้วยบัญชีนั้น หรือติดต่อโค้ช',
      'not-set-up': 'ขณะนี้ยังเชื่อมบัญชี WCA ไม่ได้ กรุณาลองใหม่ภายหลัง',
      'only-sign-in': 'WCA เป็นวิธีเข้าสู่ระบบเดียวของคุณ จึงยกเลิกการเชื่อมไม่ได้',
      failed: 'ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
    },
  },
}

/** Links or unlinks the signed-in student's WCA account. */
export default function WcaAccountCard({ initialIdentities, lang }: {
  initialIdentities: UserIdentity[]
  lang: 'en' | 'th'
}) {
  const t = T[lang]
  const [identities, setIdentities] = useState(initialIdentities)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<'doneLink' | 'doneUnlink' | null>(null)
  const [problem, setProblem] = useState<WcaLinkProblem | null>(null)
  const account = wcaAccount(identities)

  // Back from the WCA: say how it went.
  useEffect(() => {
    if (!takeWcaTrip('link')) return
    const error = authLinkOnLoad()?.error
    forgetAuthLink()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage can only be read in the browser
    if (error) setProblem(wcaLinkProblem(error))
    else if (wcaAccount(initialIdentities)) setDone('doneLink')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The browser's Back button can restore this page with the button still waiting.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false) }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  async function link() {
    setBusy(true); setDone(null); setProblem(null)
    // An abandoned Google sign-in must not redirect the return to /dashboard.
    rememberNextForGoogle(null)
    rememberWcaTrip('link')
    try {
      await linkWca()
    } catch (err: unknown) {
      takeWcaTrip('link')
      setProblem(wcaLinkProblem(err instanceof Error ? err.message : ''))
      setBusy(false)
    }
  }

  async function unlink() {
    const identity = identities.find(i => i.provider === WCA_PROVIDER)
    if (!identity || !confirm(t.confirmUnlink)) return
    setBusy(true); setDone(null); setProblem(null)
    try {
      const { error } = await supabase.auth.unlinkIdentity(identity)
      if (error) throw error
      const user = await getUser()
      setIdentities(user?.identities ?? identities.filter(i => i !== identity))
      setDone('doneUnlink')
    } catch (err: unknown) {
      setProblem(wcaLinkProblem(err instanceof Error ? err.message : ''))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1 min-w-0">
        <h2 className="font-bold text-sm text-neutral-900 dark:text-white">
          {t.title}
          {account && <span className="ml-2 text-xs font-semibold text-green-700 dark:text-green-400">✓ {t.linked}</span>}
        </h2>
        {!account ? (
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{t.intro}</p>
        ) : account.wcaId ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 break-words">
            {account.name && <>{account.name} · </>}
            <a href={wcaProfileUrl(account.wcaId)} target="_blank" rel="noopener noreferrer"
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition">
              {account.wcaId} ↗
            </a>
          </p>
        ) : (
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{t.noId}</p>
        )}
        <div aria-live="polite">
          {done && <p className="text-xs text-green-700 dark:text-green-400 mt-2">{t[done]}</p>}
          {problem && <p className="text-xs text-red-700 dark:text-red-400 mt-2">{t.problems[problem]}</p>}
        </div>
      </div>
      {!account ? (
        <button onClick={link} disabled={busy}
          className="shrink-0 px-5 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-bold transition active:scale-95 text-white disabled:opacity-60">
          {busy ? t.opening : t.link}
        </button>
      ) : identities.length > 1 && (
        <button onClick={unlink} disabled={busy}
          className="shrink-0 self-start sm:self-center py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-red-500 transition disabled:opacity-60">
          {busy ? t.unlinking : t.unlink}
        </button>
      )}
    </section>
  )
}
