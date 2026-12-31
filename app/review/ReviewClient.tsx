'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useLang } from '@/context/LanguageContext'
import { REVIEW_COMMENT_MAX, REVIEW_COMMENT_MIN } from '@/lib/reviews/rules'

interface Info {
  service: string
  sessionNumber: number
  sessionsTotal: number
  displayName: string
  submitted: boolean
}

type Lang = 'en' | 'th'

const ERRORS: Record<string, Record<Lang, string>> = {
  link_invalid: {
    en: 'This review link doesn’t work any more. It may have been used already, or a newer email replaced it.',
    th: 'ลิงก์รีวิวนี้ใช้ไม่ได้แล้ว อาจถูกใช้ไปแล้ว หรือมีอีเมลฉบับใหม่ส่งมาแทน',
  },
  already_reviewed: {
    en: 'You’ve already reviewed this session. Thank you!',
    th: 'คุณรีวิวคลาสนี้ไปแล้ว ขอบคุณมากครับ!',
  },
  not_done: {
    en: 'This can be reviewed once it’s done. A Mastery Pack is reviewed once, after its last session.',
    th: 'รีวิวได้หลังจากเรียนเสร็จแล้ว คอร์ส Mastery Pack รีวิวครั้งเดียวหลังเรียนครบทุกครั้ง',
  },
  not_found: {
    en: 'We couldn’t find this session.',
    th: 'ไม่พบคลาสนี้',
  },
  unavailable: {
    en: 'Reviews aren’t open yet. Please try again later.',
    th: 'ยังไม่เปิดให้รีวิว กรุณาลองใหม่ภายหลัง',
  },
  rating: {
    en: 'Please choose a star rating.',
    th: 'กรุณาเลือกจำนวนดาว',
  },
  comment_short: {
    en: `Please write at least ${REVIEW_COMMENT_MIN} characters.`,
    th: `กรุณาเขียนอย่างน้อย ${REVIEW_COMMENT_MIN} ตัวอักษร`,
  },
  comment_long: {
    en: `Please keep it under ${REVIEW_COMMENT_MAX} characters.`,
    th: `กรุณาเขียนไม่เกิน ${REVIEW_COMMENT_MAX} ตัวอักษร`,
  },
  server: {
    en: 'Something went wrong. Please try again.',
    th: 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง',
  },
}

function errorText(code: string, lang: Lang) {
  return (ERRORS[code] ?? ERRORS.server)[lang]
}

const STAR_LABELS: Record<Lang, string[]> = {
  en: ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'],
  th: ['ควรปรับปรุง', 'พอใช้', 'ดี', 'ดีมาก', 'ยอดเยี่ยม'],
}

export default function ReviewClient({ token, bookingId, session }: {
  token: string
  bookingId: string
  session: string
}) {
  const router = useRouter()
  const { lang } = useLang()
  const [info, setInfo] = useState<Info | null>(null)
  const [loadError, setLoadError] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [showName, setShowName] = useState(false)
  const [formError, setFormError] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      let headers: HeadersInit = {}
      let query: string
      if (token) {
        query = `t=${encodeURIComponent(token)}`
      } else if (bookingId && session) {
        // From the dashboard: needs the student to be signed in.
        const { data: { session: auth } } = await supabase.auth.getSession()
        if (!auth) {
          const here = `/review?booking=${encodeURIComponent(bookingId)}&session=${encodeURIComponent(session)}`
          router.replace(`/login?next=${encodeURIComponent(here)}`)
          return
        }
        setAccessToken(auth.access_token)
        headers = { Authorization: `Bearer ${auth.access_token}` }
        query = `booking=${encodeURIComponent(bookingId)}&session=${encodeURIComponent(session)}`
      } else {
        setLoadError('link_invalid')
        return
      }
      try {
        const res = await fetch(`/api/reviews?${query}`, { headers })
        const json = await res.json().catch(() => null) as (Info & { error?: string }) | null
        if (cancelled) return
        if (!res.ok || !json) { setLoadError(json?.error ?? 'server'); return }
        if (json.submitted) { setLoadError('already_reviewed'); return }
        setInfo(json)
      } catch {
        if (!cancelled) setLoadError('server')
      }
    }
    load()
    return () => { cancelled = true }
  }, [token, bookingId, session]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setFormError('')
    if (rating < 1) { setFormError('rating'); return }
    if ([...comment.trim()].length < REVIEW_COMMENT_MIN) { setFormError('comment_short'); return }
    setSending(true)
    try {
      const where = token
        ? { token }
        : { bookingId, sessionNumber: Number(session) }
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ ...where, rating, comment, showName }),
      })
      const json = await res.json().catch(() => null) as { error?: string } | null
      if (!res.ok) {
        const code = json?.error ?? 'server'
        if (code === 'already_reviewed' || code === 'link_invalid') setLoadError(code)
        else setFormError(code)
        return
      }
      setDone(true)
    } catch {
      setFormError('server')
    } finally {
      setSending(false)
    }
  }

  const t = (en: string, th: string) => (lang === 'th' ? th : en)
  const shownStars = hover || rating
  const length = [...comment].length

  let body: React.ReactNode
  if (done) {
    body = (
      <div className="text-center">
        <div className="text-5xl mb-4">🎉</div>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white mb-2">
          {t('Thank you for your review!', 'ขอบคุณสำหรับรีวิวครับ!')}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
          {t('It helps me coach better, and helps other cubers decide. Once it’s approved, it can appear on the NTP Cuber site.',
             'รีวิวของคุณช่วยให้การสอนดีขึ้น และช่วยให้นักคิวบ์คนอื่นตัดสินใจได้ เมื่ออนุมัติแล้ว รีวิวอาจแสดงบนเว็บไซต์ NTP Cuber')}
        </p>
        <Link href="/dashboard" className="inline-block bg-indigo-600 hover:bg-indigo-500 transition px-6 py-3 rounded-xl font-bold text-sm text-white">
          {t('Go to my dashboard', 'ไปที่แดชบอร์ด')}
        </Link>
      </div>
    )
  } else if (loadError) {
    body = (
      <div className="text-center">
        <div className="text-5xl mb-4">{loadError === 'already_reviewed' ? '✅' : '🧩'}</div>
        <p className="text-sm text-neutral-700 dark:text-neutral-300 mb-6">{errorText(loadError, lang)}</p>
        <Link href="/dashboard" className="inline-block bg-indigo-600 hover:bg-indigo-500 transition px-6 py-3 rounded-xl font-bold text-sm text-white">
          {t('Go to my dashboard', 'ไปที่แดชบอร์ด')}
        </Link>
      </div>
    )
  } else if (!info) {
    body = (
      <div className="flex justify-center py-10" role="status">
        <span className="sr-only">{t('Loading…', 'กำลังโหลด…')}</span>
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  } else {
    // A pack is reviewed as a whole (saved under its last session). Links
    // for a single session of a pack, sent before that change, still work.
    const wholePack = info.sessionsTotal > 1 && info.sessionNumber === info.sessionsTotal
    const sessionLine = wholePack
      ? t(' · whole pack', ' · ทั้งคอร์ส')
      : info.sessionsTotal > 1
        ? t(` · session ${info.sessionNumber} of ${info.sessionsTotal}`, ` · ครั้งที่ ${info.sessionNumber} จาก ${info.sessionsTotal}`)
        : ''
    body = (
      <form onSubmit={submit} noValidate>
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-2">
          {t('Session review', 'รีวิวคลาสเรียน')}
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white mb-1">
          {wholePack
            ? t('How was your pack?', 'คอร์สนี้เป็นอย่างไรบ้าง?')
            : t('How was your session?', 'คลาสเรียนเป็นอย่างไรบ้าง?')}
        </h1>
        <p className="text-sm text-neutral-500 mb-7 break-words">{info.service}{sessionLine}</p>

        <fieldset className="mb-6">
          <legend className="block text-xs font-bold text-neutral-500 uppercase tracking-widest mb-2">
            {t('Your rating', 'คะแนน')}
          </legend>
          <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map(n => (
              <label key={n} className="cursor-pointer p-1" onMouseEnter={() => setHover(n)}>
                <input type="radio" name="rating" value={n} checked={rating === n}
                  onChange={() => { setRating(n); if (formError === 'rating') setFormError('') }}
                  className="sr-only peer" />
                <span className="sr-only">{n} – {STAR_LABELS[lang][n - 1]}</span>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"
                  className={`w-9 h-9 transition peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 rounded ${n <= shownStars ? 'text-amber-400' : 'text-neutral-300 dark:text-neutral-700'}`}>
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.958a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.367 2.446a1 1 0 00-.363 1.118l1.287 3.957c.3.922-.755 1.688-1.539 1.118l-3.367-2.445a1 1 0 00-1.175 0l-3.366 2.445c-.784.57-1.838-.196-1.539-1.118l1.286-3.957a1 1 0 00-.363-1.118L2.813 9.385c-.783-.57-.38-1.81.588-1.81h4.163a1 1 0 00.95-.69l1.286-3.958z" />
                </svg>
              </label>
            ))}
            <span className="ml-2 text-sm font-semibold text-neutral-600 dark:text-neutral-400 min-h-[1.25rem]">
              {shownStars ? STAR_LABELS[lang][shownStars - 1] : ''}
            </span>
          </div>
        </fieldset>

        <div className="mb-5">
          <label htmlFor="review-comment" className="block text-xs font-bold text-neutral-500 uppercase tracking-widest mb-2">
            {t('Your review', 'รีวิวของคุณ')}
          </label>
          <textarea id="review-comment" value={comment} rows={5} maxLength={REVIEW_COMMENT_MAX + 50}
            onChange={e => { setComment(e.target.value); if (formError.startsWith('comment')) setFormError('') }}
            placeholder={t('What did you learn, and what changed in your solving?', 'ได้เรียนรู้อะไรบ้าง และการแก้คิวบ์ของคุณเปลี่ยนไปอย่างไร?')}
            className="w-full bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 focus:border-indigo-500 outline-none px-4 py-3 rounded-xl text-sm text-neutral-900 dark:text-white placeholder-neutral-500 transition" />
          <p className={`text-right text-[11px] mt-1 ${length > REVIEW_COMMENT_MAX ? 'text-red-500' : 'text-neutral-500'}`}>
            {length}/{REVIEW_COMMENT_MAX}
          </p>
        </div>

        <label className="flex items-start gap-3 mb-6 cursor-pointer">
          <input type="checkbox" checked={showName} onChange={e => setShowName(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0" />
          <span className="text-sm text-neutral-700 dark:text-neutral-300">
            {info.displayName
              ? t(`Show my name with the review as “${info.displayName}”`, `แสดงชื่อของฉันกับรีวิวเป็น “${info.displayName}”`)
              : t('Show my name with the review', 'แสดงชื่อของฉันกับรีวิว')}
            <span className="block text-xs text-neutral-500 mt-0.5">
              {t('Leave this unticked to appear as “NTP Cuber student”.', 'หากไม่เลือก จะแสดงเป็น “ผู้เรียน NTP Cuber”')}
            </span>
          </span>
        </label>

        {formError && <p className="text-sm text-red-600 dark:text-red-400 mb-4" role="alert">{errorText(formError, lang)}</p>}

        <button type="submit" disabled={sending}
          className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition px-6 py-3 rounded-xl font-bold text-sm text-white">
          {sending ? t('Sending…', 'กำลังส่ง…') : t('Send review', 'ส่งรีวิว')}
        </button>
        <p className="text-xs text-neutral-500 mt-3 text-center">
          {t('Reviews are read before they appear on the site.', 'รีวิวจะได้รับการตรวจก่อนแสดงบนเว็บไซต์')}
        </p>
      </form>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-24">
      <div className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-sm dark:shadow-none">
        {body}
      </div>
    </div>
  )
}
