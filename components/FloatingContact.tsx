'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { MessageCircle, MessageCircleMore, X } from 'lucide-react'
import { useLang } from '@/context/LanguageContext'
import { FB_MESSENGER_URL } from '@/lib/contact'

// Pages where the floating button should not appear.
const HIDDEN_PREFIXES = ['/admin', '/login']

const content = {
  en: {
    open: 'Contact us',
    close: 'Close contact options',
    messenger: 'Chat on Messenger',
  },
  th: {
    open: 'ติดต่อเรา',
    close: 'ปิดช่องทางติดต่อ',
    messenger: 'แชทผ่าน Messenger',
  },
}

export default function FloatingContact() {
  const { lang } = useLang()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const c = content[lang]

  // Close on outside click / tap and on Escape.
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Collapse when navigating to another page (adjust state during render).
  const [prevPath, setPrevPath] = useState(pathname)
  if (pathname !== prevPath) {
    setPrevPath(pathname)
    setOpen(false)
  }

  if (HIDDEN_PREFIXES.some(p => pathname?.startsWith(p))) return null

  return (
    <div
      ref={rootRef}
      className="fixed right-4 sm:right-6 bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-6 z-40 flex flex-col items-end gap-3"
    >
      {/* Speed-dial options */}
      <a
        href={FB_MESSENGER_URL}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        onClick={() => setOpen(false)}
        className={`group flex items-center gap-3 transition-all duration-300 ease-out motion-reduce:transition-none ${
          open
            ? 'translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none translate-y-4 scale-90 opacity-0'
        }`}
      >
        <span className="rounded-full border border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-200 shadow-lg group-hover:text-indigo-500 transition-colors">
          {c.messenger}
        </span>
        <span className="mr-1 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 via-blue-500 to-violet-500 text-white shadow-lg shadow-blue-500/30 ring-1 ring-white/20 transition-transform group-hover:scale-105">
          <MessageCircle className="h-6 w-6" strokeWidth={2.25} />
        </span>
      </a>

      {/* Main toggle */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-label={open ? c.close : c.open}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xl shadow-indigo-500/30 ring-1 ring-white/10 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-neutral-950"
      >
        <MessageCircleMore
          aria-hidden
          className={`absolute h-6 w-6 transition-all duration-300 motion-reduce:transition-none ${
            open ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'
          }`}
        />
        <X
          aria-hidden
          className={`absolute h-6 w-6 transition-all duration-300 motion-reduce:transition-none ${
            open ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0'
          }`}
        />
      </button>
    </div>
  )
}
