'use client'

import { useState, useRef, useEffect } from 'react'
import type { Testimonial } from '@/lib/testimonials'

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5 mb-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <svg
          key={i}
          className={`w-4 h-4 ${i < rating ? 'text-amber-400' : 'text-neutral-300 dark:text-neutral-700'}`}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.958a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.367 2.446a1 1 0 00-.363 1.118l1.287 3.957c.3.922-.755 1.688-1.539 1.118l-3.367-2.445a1 1 0 00-1.175 0l-3.366 2.445c-.784.57-1.838-.196-1.539-1.118l1.286-3.957a1 1 0 00-.363-1.118L2.813 9.385c-.783-.57-.38-1.81.588-1.81h4.163a1 1 0 00.95-.69l1.286-3.958z" />
        </svg>
      ))}
    </div>
  )
}

const CARD_CLASS =
  'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 shadow-sm dark:shadow-none flex flex-col'

function CardContent({ t, lang }: { t: Testimonial; lang: string }) {
  const name = t.anonymous || !t.name
    ? (lang === 'th' ? 'ผู้เรียน NTP Cuber' : 'NTP Cuber student')
    : t.name
  const initials = t.anonymous || !t.name
    ? '★'
    : t.name.split(/\s+/).filter(Boolean).map(w => [...w][0]).join('').slice(0, 2).toUpperCase()
  const quote = lang === 'th' && t.quoteTh ? t.quoteTh : t.quoteEn
  return (
    <>
      <StarRating rating={t.rating} />
      <p className="text-neutral-700 dark:text-neutral-300 text-sm leading-relaxed mb-6 flex-1">
        &ldquo;<span className="whitespace-pre-line">{quote}</span>&rdquo;
      </p>
      <div className="flex items-center gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-xs font-black text-white shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="font-bold text-neutral-900 dark:text-white text-sm truncate">{name}</p>
          <p className="text-xs text-neutral-500 break-words">{t.service}</p>
        </div>
      </div>
    </>
  )
}

interface TestimonialsStackProps {
  testimonials: Testimonial[]
  lang: string
}

const STACK_DEPTH = 3 // top card + 2 peeking behind
const SWIPE_THRESHOLD = 50 // px
const AXIS_LOCK_DISTANCE = 8 // px moved before deciding swipe vs. scroll
const ANIM_MS = 300
const OFFSCREEN = 'translateX(-120%) rotate(-12deg)'

export default function TestimonialsStack({ testimonials, lang }: TestimonialsStackProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  // Card flying off to the left after "next"
  const [leaving, setLeaving] = useState<number | null>(null)
  // Card sliding in from the left after "prev" (ready = animation started)
  const [entering, setEntering] = useState<{ idx: number; ready: boolean } | null>(null)
  const touchStart = useRef({ x: 0, y: 0 })
  const axis = useRef<'x' | 'y' | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const total = testimonials.length

  const wrap = (i: number) => ((i % total) + total) % total

  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    if (enterTimer.current) clearTimeout(enterTimer.current)
  }, [])

  // Start the slide-in on the frame after the entering card mounts off-screen
  useEffect(() => {
    if (!entering || entering.ready) return
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setEntering(e => (e ? { ...e, ready: true } : e)))
    )
    return () => cancelAnimationFrame(raf)
  }, [entering])

  function next() {
    if (total < 2) return
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setEntering(null)
    setLeaving(activeIndex)
    setActiveIndex(wrap(activeIndex + 1))
    leaveTimer.current = setTimeout(() => setLeaving(null), ANIM_MS)
  }

  function prev() {
    if (total < 2) return
    if (enterTimer.current) clearTimeout(enterTimer.current)
    const target = wrap(activeIndex - 1)
    setLeaving(null)
    setEntering({ idx: target, ready: false })
    setActiveIndex(target)
    enterTimer.current = setTimeout(() => setEntering(null), ANIM_MS + 50)
  }

  function goTo(index: number) {
    const target = wrap(index)
    if (target === activeIndex) return
    if (target === wrap(activeIndex + 1)) return next()
    if (target === wrap(activeIndex - 1)) return prev()
    // Jumping further: slide the target in from the left
    if (target < activeIndex) {
      if (enterTimer.current) clearTimeout(enterTimer.current)
      setLeaving(null)
      setEntering({ idx: target, ready: false })
      setActiveIndex(target)
      enterTimer.current = setTimeout(() => setEntering(null), ANIM_MS + 50)
    } else {
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
      setEntering(null)
      setLeaving(activeIndex)
      setActiveIndex(target)
      leaveTimer.current = setTimeout(() => setLeaving(null), ANIM_MS)
    }
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    axis.current = null
    setDragging(true)
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (!dragging) return
    const dx = e.touches[0].clientX - touchStart.current.x
    const dy = e.touches[0].clientY - touchStart.current.y
    if (!axis.current) {
      if (Math.abs(dx) < AXIS_LOCK_DISTANCE && Math.abs(dy) < AXIS_LOCK_DISTANCE) return
      axis.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (axis.current === 'x') setDragX(dx)
  }

  function handleTouchEnd() {
    if (axis.current === 'x') {
      if (dragX > SWIPE_THRESHOLD) prev()
      else if (dragX < -SWIPE_THRESHOLD) next()
    }
    axis.current = null
    setDragX(0)
    setDragging(false)
  }

  // Stack slots: front card first, then the cards peeking behind it
  const stack = Array.from({ length: Math.min(STACK_DEPTH, total) }, (_, offset) => ({
    idx: wrap(activeIndex + offset),
    offset,
  }))
  const inStack = new Set(stack.map(s => s.idx))
  // Render back-to-front so the front card is last in the DOM (on top);
  // the leaving card goes above everything while it flies away.
  const rendered = [...stack].reverse()
  if (leaving !== null && !inStack.has(leaving)) rendered.push({ idx: leaving, offset: -1 })

  return (
    <div className="relative max-w-xl mx-auto">
      {/* Card stack. Invisible copies of every card size the stack to the tallest review. */}
      <div
        className="relative grid select-none"
        style={{ touchAction: 'pan-y' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {testimonials.map((t, i) => (
          <div key={`sizer-${i}`} aria-hidden className={`${CARD_CLASS} invisible col-start-1 row-start-1`}>
            <CardContent t={t} lang={lang} />
          </div>
        ))}

        {rendered.map(({ idx, offset }) => {
          const t = testimonials[idx]
          const isLeaving = offset === -1
          const isFront = offset === 0
          const isEntering = isFront && entering?.idx === idx
          const isDragged = isFront && dragging && dragX !== 0

          let transform: string
          let opacity: number
          if (isLeaving) {
            transform = OFFSCREEN
            opacity = 0
          } else if (isEntering && !entering.ready) {
            transform = OFFSCREEN
            opacity = 0
          } else {
            const scale = 1 - offset * 0.05
            const translateY = offset * 14
            const drag = isDragged ? ` translateX(${dragX}px) rotate(${dragX / 20}deg)` : ''
            transform = `translateY(${translateY}px) scale(${scale})${drag}`
            opacity = 1 - offset * 0.35
          }
          const animate = !isDragged && !(isEntering && !entering.ready)

          return (
            <div
              key={idx}
              aria-hidden={!isFront}
              className={`absolute inset-0 ${CARD_CLASS} ${isFront ? 'hover:border-indigo-500/40' : ''} ease-out`}
              style={{
                transform,
                opacity,
                zIndex: isLeaving ? STACK_DEPTH + 1 : STACK_DEPTH - offset,
                transitionProperty: animate ? 'transform, opacity' : 'none',
                transitionDuration: `${ANIM_MS}ms`,
                pointerEvents: isFront ? 'auto' : 'none',
              }}
            >
              <CardContent t={t} lang={lang} />
            </div>
          )
        })}
      </div>

      {/* Desktop arrows */}
      <button
        type="button"
        onClick={prev}
        aria-label="Previous testimonial"
        className="hidden sm:flex absolute left-[-3.5rem] top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 hover:border-indigo-500 text-neutral-400 hover:text-indigo-400 transition"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>
      <button
        type="button"
        onClick={next}
        aria-label="Next testimonial"
        className="hidden sm:flex absolute right-[-3.5rem] top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 hover:border-indigo-500 text-neutral-400 hover:text-indigo-400 transition"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>

      {/* Dot indicators */}
      <div className="flex justify-center gap-2 mt-8">
        {testimonials.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Go to testimonial ${i + 1}`}
            className={`h-2 rounded-full transition-all ${
              i === activeIndex ? 'w-6 bg-indigo-500' : 'w-2 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400 dark:hover:bg-neutral-600'
            }`}
          />
        ))}
      </div>
    </div>
  )
}
