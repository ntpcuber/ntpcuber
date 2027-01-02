'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useLang } from '@/context/LanguageContext'
import { supabase, signOut } from '@/lib/supabase'
import { displayName } from '@/lib/auth/displayName'
import type { User } from '@supabase/supabase-js'
import { useTheme } from '@/context/ThemeContext'

const RESOURCE_GROUPS = [
  {
    label: '2x2',
    links: [
      { href: '/resources/2x2/cll', label: 'CLL' },
      { href: '/resources/2x2/eg1', label: 'EG-1' },
      { href: '/resources/2x2/eg2', label: 'EG-2' },
    ],
  },
  {
    label: '3x3',
    links: [{ href: '/resources/3x3/zbll', label: 'ZBLL' }],
  },
  {
    label: 'Megaminx',
    links: ['eo', 'co', 'ep', 'cp'].map(s => ({
      href: `/resources/megaminx/4lll#${s}`,
      label: `4LLL – ${s.toUpperCase()}`,
    })),
  },
]

export default function Navbar() {
  const { lang, toggleLang } = useLang()
  const { theme, toggleTheme } = useTheme()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [resOpen, setResOpen] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false)
  const [mobileResOpen, setMobileResOpen] = useState(false)
  const resRef = useRef<HTMLDivElement>(null)
  const resBtnRef = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()

  function closeAll() {
    setResOpen(false)
    setMobileOpen(false)
    setMobileResOpen(false)
  }

  // Close menus when the page changes
  useEffect(() => { closeAll() }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // Close the desktop menu on outside click / Escape
  useEffect(() => {
    if (!resOpen) return
    function onDown(e: MouseEvent | TouchEvent) {
      if (resRef.current && !resRef.current.contains(e.target as Node)) setResOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setResOpen(false); resBtnRef.current?.focus() }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [resOpen])

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => setUser(user))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  const t = (en: string, th: string) => lang === 'th' ? th : en

  const isAdmin = (user?.app_metadata as Record<string, unknown>)?.is_admin === true
  const name = displayName(user?.user_metadata, user?.email)
  const initials = name.slice(0, 2).toUpperCase()
  const avatar = user?.user_metadata?.avatar_url as string | undefined

  async function handleSignOut() {
    await signOut()
    setUser(null)
    window.location.href = '/'
  }

  return (
    <header className="sticky top-0 z-50 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-b border-neutral-200/50 dark:border-neutral-800/50">
      <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-4">
        {/* Brand */}
        <Link href="/" className="flex items-center shrink-0 text-neutral-900 dark:text-white">
          <svg
            viewBox="0 0 460 130"
            className="h-9 w-auto md:h-11"
            role="img"
            aria-label="NTP Cuber Academy"
          >
            <defs>
              <linearGradient id="cubeGradientNavbar" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#06b6d4" />
              </linearGradient>
            </defs>

            <g transform="translate(20, 15)">
              <g transform="translate(10, 10)">
                <path d="M 55,10 L 100,32 L 55,55 L 10,32 Z" fill="url(#cubeGradientNavbar)" opacity="0.85" />
                <path d="M 10,32 L 55,55 L 55,110 L 10,88 Z" fill="url(#cubeGradientNavbar)" opacity="0.7" />
                <path d="M 55,55 L 100,32 L 100,88 L 55,110 Z" fill="url(#cubeGradientNavbar)" />

                <path d="M 55,25 L 78,36 M 55,40 L 32,29" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
                <path d="M 32,50 L 32,75 M 78,50 L 78,75" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />

                <path d="M 5,85 C -10,120 40,125 70,115 C 105,105 120,70 100,55" fill="none" stroke="url(#cubeGradientNavbar)" strokeWidth="5" strokeLinecap="round" />
              </g>

              <text x="145" y="68" fontFamily="system-ui, -apple-system, sans-serif" fontSize="44" fontWeight="900" fill="currentColor" className="text-neutral-900 dark:text-white" letterSpacing="2">NTP</text>
              <text x="242" y="68" fontFamily="system-ui, -apple-system, sans-serif" fontSize="44" fontWeight="800" fill="#3b82f6" letterSpacing="1">CUBER</text>
              <text x="147" y="105" fontFamily="system-ui, -apple-system, sans-serif" fontSize="24" fontWeight="600" fill="#9ca3af" letterSpacing="9">ACADEMY</text>
              <rect x="147" y="117" width="280" height="3" fill="url(#cubeGradientNavbar)" rx="1.5" opacity="0.4" />
            </g>
          </svg>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex gap-8 text-sm font-medium">
          <Link href="/" className="text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors">
            {t('Home', 'หน้าแรก')}
          </Link>
          <Link href="/courses" className="text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors">
            {t('Courses', 'คอร์สเรียน')}
          </Link>
          <Link href="/coaching" className="text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors">
            {t('Coaching', 'เรียนตัวต่อตัว')}
          </Link>

          {/* Resources dropdown */}
          <div
            ref={resRef}
            className="relative flex items-center gap-1"
            onPointerEnter={e => { if (e.pointerType === 'mouse') setResOpen(true) }}
            onPointerLeave={e => { if (e.pointerType === 'mouse') setResOpen(false) }}
            onBlur={e => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setResOpen(false)
            }}
          >
            <Link
              href="/resources"
              onClick={closeAll}
              className={`hover:text-indigo-400 transition-colors ${resOpen ? 'text-indigo-400' : 'text-neutral-600 dark:text-neutral-400'}`}
            >
              {t('Resources', 'แหล่งเรียนรู้')}
            </Link>

            <button
              ref={resBtnRef}
              type="button"
              aria-expanded={resOpen}
              aria-controls="resources-menu"
              aria-label={t('Toggle resources menu', 'เปิดเมนูแหล่งเรียนรู้')}
              onClick={e => {
                // A mouse click arrives while hover has already opened the menu, so keep it open.
                const pt = (e.nativeEvent as PointerEvent).pointerType
                if (pt === 'mouse') setResOpen(true)
                else setResOpen(o => !o)
              }}
              className="p-1 text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors"
            >
              <svg
                className={`w-4 h-4 transition-transform ${resOpen ? 'rotate-180' : ''}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {resOpen && (
              <div id="resources-menu" className="absolute top-full left-0 pt-2 min-w-[240px] z-50">
                <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-2xl py-2">
                  <Link
                    href="/resources/notation"
                    onClick={closeAll}
                    className="block px-5 py-2.5 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-indigo-400 transition-colors text-sm"
                  >
                    {t('Puzzle Notation', 'สัญลักษณ์การหมุน')}
                  </Link>
                  {RESOURCE_GROUPS.map(g => (
                    <div key={g.label} className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                      <p className="px-5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-widest text-neutral-500">
                        {g.label}
                      </p>
                      {g.links.map(l => (
                        <Link
                          key={l.href}
                          href={l.href}
                          onClick={closeAll}
                          className="block px-5 py-2.5 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-indigo-400 transition-colors text-sm"
                        >
                          {l.label}
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-3">
          {/* Auth widget */}
          <div className="hidden md:block">
            {!user ? (
              <Link href="/login" className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 transition text-xs font-bold text-white">
                <svg 
                  xmlns="http://www.w3.org/2000/svg" 
                  viewBox="0 0 24 24" 
                  fill="none" 
                  stroke="currentColor" 
                  strokeWidth="2.5" 
                  strokeLinecap="round" 
                  strokeLinejoin="round" 
                  className="w-3.5 h-3.5" /* Sizes the icon */
                >
                  <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                  <polyline points="10 17 15 12 10 7" />
                  <line x1="15" x2="3" y1="12" y2="12" />
                </svg>
                Login
              </Link>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setAvatarMenuOpen(o => !o)}
                  className="inline-flex items-center gap-2 bg-neutral-100 dark:bg-white/5 border border-neutral-300 dark:border-white/10 rounded-full px-3 py-1.5 cursor-pointer hover:border-indigo-500/50 transition"
                >
                  {avatar
                    ? <img src={avatar} className="w-6 h-6 rounded-full object-cover" alt="avatar" />
                    : <div className="w-6 h-6 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-[10px] font-black text-white">{initials}</div>
                  }
                  <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 max-w-[6rem] truncate">{name.split(' ')[0]}</span>
                  <svg className="w-3 h-3 text-neutral-600 dark:text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7"/></svg>
                </button>
                {avatarMenuOpen && (
                  <div className="absolute right-0 top-[calc(100%+0.4rem)] min-w-[11rem] bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl py-1.5 z-50">
                    <div className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 mb-1">
                      <p className="text-[10px] text-neutral-500">Signed in as</p>
                      <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate">{user.email}</p>
                    </div>
                    {isAdmin && (
                      <Link href="/admin" onClick={() => setAvatarMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-green-700 dark:text-green-400 hover:bg-green-400/10 rounded-lg mx-1 transition">
                        Admin Console
                      </Link>
                    )}
                    <Link href="/dashboard" onClick={() => setAvatarMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-xs font-semibold border-neutral-300 dark:border-neutral-700 hover:bg-indigo-500/10 rounded-lg mx-1 transition">
                      My Dashboard
                    </Link>
                    <button onClick={handleSignOut} className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-400/10 rounded-lg mx-1 transition text-left">
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lang toggle */}
          <button
            onClick={toggleLang}
            className="flex items-center gap-2 rounded-full border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 px-4 py-1.5 text-xs font-bold uppercase tracking-widest border-neutral-300 dark:border-neutral-700 hover:border-indigo-500 hover:text-indigo-400 transition-all"
          >
            {lang === 'en' ? 'TH' : 'EN'}
          </button>

          {/* Theme toggle */}
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="flex items-center justify-center rounded-full border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 w-8 h-8 text-neutral-600 dark:text-neutral-300 hover:border-indigo-500 hover:text-indigo-500 transition-all"
          >
            {theme === 'dark' ? (
              // Sun icon
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M12 7a5 5 0 100 10 5 5 0 000-10z" />
              </svg>
            ) : (
              // Moon icon
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>

          {/* Hamburger */}
          <button onClick={() => setMobileOpen(o => !o)} className="md:hidden p-2 text-neutral-600 dark:text-neutral-400 hover:text-indigo-400">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mobileOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 max-h-[80vh] overflow-y-auto">
          <nav className="flex flex-col px-6 py-4 gap-2 text-sm font-medium">
            {[
              { href: '/', label: t('Home', 'หน้าแรก') },
              { href: '/courses', label: t('Courses', 'คอร์สเรียน') },
              { href: '/coaching', label: t('Coaching', 'เรียนตัวต่อตัว') },
            ].map(item => (
              <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className="text-neutral-600 dark:text-neutral-400 py-2 border-b border-neutral-200/50 dark:border-neutral-800/50 hover:text-indigo-400 transition-colors">
                {item.label}
              </Link>
            ))}
            <div className="border-b border-neutral-200/50 dark:border-neutral-800/50">
              <button
                type="button"
                onClick={() => setMobileResOpen(o => !o)}
                aria-expanded={mobileResOpen}
                className="w-full flex items-center justify-between py-2 text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors"
              >
                <span>{t('Resources', 'แหล่งเรียนรู้')}</span>
                <svg
                  className={`w-4 h-4 transition-transform ${mobileResOpen ? 'rotate-180' : ''}`}
                  fill="none" stroke="currentColor" viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {mobileResOpen && (
                <div className="pb-3 pl-3 space-y-3">
                  <Link href="/resources" onClick={closeAll} className="block text-sm font-semibold text-indigo-500">
                    {t('All resources', 'ดูทั้งหมด')}
                  </Link>
                  <Link href="/resources/notation" onClick={closeAll} className="block py-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors">
                    {t('Puzzle Notation', 'สัญลักษณ์การหมุน')}
                  </Link>
                  {RESOURCE_GROUPS.map(g => (
                    <div key={g.label}>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 mb-1">{g.label}</p>
                      <div className="flex flex-col">
                        {g.links.map(l => (
                          <Link
                            key={l.href}
                            href={l.href}
                            onClick={closeAll}
                            className="py-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-indigo-400 transition-colors"
                          >
                            {l.label}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {!user ? (
              <Link href="/login" onClick={() => setMobileOpen(false)} className="text-neutral-600 dark:text-neutral-400 py-2">Login / Sign Up</Link>
            ) : (
              <>
                {isAdmin && <Link href="/admin" onClick={() => setMobileOpen(false)} className="text-green-700 dark:text-green-400 py-2 font-semibold">Admin Console</Link>}
                <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="text-neutral-600 dark:text-neutral-400 py-2">My Dashboard</Link>
                <button onClick={handleSignOut} className="text-red-600 dark:text-red-400 py-2 text-left">Sign Out</button>
              </>
            )}
          </nav>
        </div>
      )}

      {/* Close avatar menu on outside click */}
      {avatarMenuOpen && <div className="fixed inset-0 z-40" onClick={() => setAvatarMenuOpen(false)} />}
    </header>
  )
}