'use client'

import { useState, useEffect, useRef } from 'react'
import { useLang } from '@/context/LanguageContext'
import { supabase, getUser } from '@/lib/supabase'
import Link from 'next/link'
import testimonials from '@/lib/testimonials'
import TestimonialsStack from '@/components/TestimonialsStack'
import YouTubeLite from '@/components/YouTubeLite'
import { useScrollReveal } from '@/hooks/useScrollReveal'
import { FB_MESSENGER_URL } from '@/lib/contact'
import { formatBaht, isCritique as isCritiqueCode, isOnsite as isOnsiteCode, isOnsiteDay, type PricingSnapshot, type ServiceCode } from '@/lib/coaching/pricing'
import OnsiteLocation, { EMPTY_ONSITE, onsiteReady, type OnsiteState } from './OnsiteLocation'

// ─── Data ────────────────────────────────────────────────────────────────────

const WCA_EVENTS = ['3x3','2x2','4x4','5x5','6x6','7x7','OH (One-Handed)','Skewb','Pyraminx','Square-1','Megaminx']
const DAYS = [
  { value: 'Mon', en: 'Mon', th: 'จันทร์' },
  { value: 'Fri', en: 'Fri', th: 'ศุกร์' },
  { value: 'Sat', en: 'Sat', th: 'เสาร์' },
  { value: 'Sun', en: 'Sun', th: 'อาทิตย์' },
]

const TABS = [
  { id: 'critique', label: 'tabCritique' },
  { id: 'live',     label: 'tabLive' },
  { id: 'pack',     label: 'tabPack' },
  { id: 'onsite',   label: 'tabOnsite' },
] as const
type TabId = typeof TABS[number]['id']

const cnt = {
  en: {
    whyMeTitle: 'Why me?',
    whyMeBenefits: [
      { title: 'Multi-Event Specialist', desc: 'Expertise across various WCA events.' },
      { title: 'Identify & Strengthen', desc: 'Personalized analysis of your weaknesses.' },
      { title: 'Standardize Foundation', desc: 'Refining fundamental techniques.' },
      { title: 'Taylor-made Advice', desc: 'Custom drills for your turning style.' },
    ],
  },
  th: {
    whyMeTitle: 'ทำไมต้องเรียนกับผม?',
    whyMeBenefits: [
      { title: 'เชี่ยวชาญหลายประเภท', desc: 'มีประสบการณ์แข่ง WCA หลากหลายประเภท' },
      { title: 'วิเคราะห์จุดอ่อน', desc: 'วิเคราะห์และแก้ไขจุดอ่อนรายบุคคล' },
      { title: 'ปรับพื้นฐานให้แน่น', desc: 'เสริมสร้างเทคนิคพื้นฐานเพื่อความเร็วที่ยั่งยืน' },
      { title: 'คำแนะนำเฉพาะตัว', desc: 'แบบฝึกหัดที่ออกแบบมาเพื่อสไตล์การหมุนของคุณ' },
    ],
  },
}

// Prices are NOT here: they come from the server (lib/coaching/pricing.ts).
interface Service {
  code: ServiceCode
  group: TabId                          // which tab the card belongs to
  popular?: boolean                     // shows the "Most Popular" badge
  publishesVideo?: boolean              // critique video is posted publicly on YouTube
  name: string
  desc: string[]
}

type Fmt = (price: string) => string   // takes an already formatted price, e.g. "฿350"

const translations: Record<string, {
  title: string; subtitle: string; pricingTitle: string; bookTitle: string
  formGoal: string; formName: string; formEmail: string; formService: string
  formButton: string; paymentInstruction: string; receiptLabel: string
  confirmCheckbox: string; sending: string; bookNow: string
  services: Service[]
  perksTitle: string; perksDesc: string; perksReturn: Fmt; perksSignIn: string
  returnLabel: string; returnSaved: Fmt; returnTeaser: string; returnTeaserSub: string; returnSignIn: string
  packSaving: Fmt; packSavingDesc: string; packSavingDescPromo: Fmt
  promoPill: string; promoHeadline: (single: string, pack: string) => string
  promoSub: (lastDay: string, nextStart: string) => string; promoCta: string; promoBadge: string
  promoRise: (date: string, price: string) => string
  promoReturnTitle: string; promoReturnBody: Fmt
  promoTerms: (lastDay: string, single: string, pack: string) => string
  promoPackFaq: (date: string) => string
  promoUseByPack: (date: string) => string; promoUseBySingle: (date: string) => string; promoCardUseBy: (date: string) => string
  previewNote: (d: string) => string
  errPriceChanged: Fmt; errNotEligible: string
  errOutOfRange: string; errOnsiteUnavailable: string; errPickLocation: string
  tabCritique: string; tabLive: string; tabPack: string; tabOnsite: string
  perHour: string; onsiteDaysNote: string; onsiteTravelNote: string; onsiteCancel: string; onsiteBadge: string
  sampleTitle: string; sampleDesc: string; sampleBullets: string[]; sampleVideoTitle: string
  successTitle: string; successBody: string; successAgain: string; successDashboard: string
  errSave: string; errFileTooLarge: string; errPickDay: string; errSameTime: string
  stepService: string; stepDetails: string; stepPayment: string; btnBack: string; btnNext: string
  howTitle: string; howSteps: { title: string; desc: string }[]
  faqTitle: string; faqItems: { q: string; a: string; packExpiry?: boolean; onsiteOnly?: boolean }[]; faqMore: string; faqMoreLink: string
  youtubeNote: string
}> = {
  en: {
    title: 'Elite Speedcubing Coaching',
    subtitle: 'Break through your plateaus with personalized training in advanced methods from a well-rounded competitive experience coach.',
    pricingTitle: 'Coaching Options',
    bookTitle: 'Reserve Your Session',
    formGoal: 'Your Goal / Focus for this session',
    formName: 'Full Name',
    formEmail: 'Email Address',
    formService: 'Select Service',
    formButton: 'Confirm Booking',
    paymentInstruction: 'Scan QR to Pay',
    receiptLabel: 'Upload Payment Receipt (Required)',
    confirmCheckbox: 'I have completed the payment and uploaded the receipt.',
    sending: 'Sending...',
    bookNow: 'Book Now',
    perksTitle: 'Sign in for exclusive perks',
    perksDesc: 'Your name & email auto-fill at checkout.',
    perksReturn: p => ` Returning clients unlock a discounted ${p} rate on 1-hr sessions.`,
    perksSignIn: 'Sign In',
    returnLabel: 'Return Client',
    returnSaved: p => `Saved ${p}`,
    packSaving: p => `Save ${p}`,
    packSavingDesc: 'vs individual sessions',
    packSavingDescPromo: p => `vs. 4 regular 1-hr sessions (4 × ${p})`,
    promoPill: 'Year-end promo',
    promoHeadline: (single, pack) => `1-hr live coaching ${single} · Mastery Pack ${pack}`,
    promoSub: (lastDay, nextStart) => `Book and pay by ${lastDay} to lock in the promo price. New prices start ${nextStart}.`,
    promoCta: 'Book the promo',
    promoBadge: 'Promo',
    promoRise: (date, price) => `From ${date}: ${price}`,
    promoReturnTitle: 'Returning client?',
    promoReturnBody: p => `You get the ${p} promo price too.`,
    promoTerms: (lastDay, single, pack) => `Promo prices apply to bookings paid by ${lastDay}. Single sessions must be used by ${single} and Mastery Pack sessions by ${pack}.`,
    promoPackFaq: date => ` Packs bought at the promo price must be used by ${date}.`,
    promoUseByPack: date => `Promo price: all 4 Mastery Pack sessions must be completed by ${date}.`,
    promoUseBySingle: date => `Promo price: this session must be used by ${date}.`,
    promoCardUseBy: date => `Complete all 4 sessions by ${date}`,
    previewNote: d => `Preview: showing prices for ${d} (Bangkok time). Only on preview and local builds.`,
    errPriceChanged: p => `Your booking wasn't saved because the price changed to ${p} while you were booking. If you've already paid, message us on Facebook and we'll sort it out.`,
    errNotEligible: "The returning-client rate isn't available for this account. Please choose the regular 1-hour session.",
    returnTeaser: 'Return Client Rate — Unlocked',
    returnTeaserSub: 'Available after completing a 1-hr session.',
    returnSignIn: 'Sign in to check eligibility',
    errOutOfRange: "This location is outside our onsite area. Please message us on Facebook.",
    errOnsiteUnavailable: "Onsite booking isn't available right now. Please message us on Facebook.",
    errPickLocation: 'Please choose the session length and location, and wait for your price.',
    tabCritique: 'Critique', tabLive: 'Live Sessions', tabPack: 'Mastery Pack', tabOnsite: 'Onsite',
    perHour: '/ hr',
    onsiteDaysNote: 'Onsite sessions are on Saturdays and Sundays only.',
    onsiteTravelNote: '+ travel fee. Your final price shows after you enter the location.',
    onsiteCancel: 'Late cancellation (less than 24 hours before the session): only the session fee is refunded. The travel fee is not refunded.',
    onsiteBadge: 'Online & Onsite Sessions Available',
    sampleTitle: 'See what you get',
    sampleDesc: 'A real **video critique** delivered to a past client. Every critique follows this same format, tailored to your own solves.',
    sampleBullets: [
      'Solve-by-solve breakdown of your recorded solves',
      'Strengths and inefficiencies pointed out on screen',
      'Lookahead, turning and ergonomics feedback',
      'A clear list of what to practise next',
    ],
    sampleVideoTitle: 'Sample video critique',
    successTitle: 'Booking received!',
    successBody: "We'll review your payment and confirm by email shortly. You can also track the status on your dashboard.",
    successAgain: 'Book another session',
    successDashboard: 'View my bookings',
    errSave: "Something went wrong and your booking wasn't saved. Please try again, or message me on Facebook.",
    errFileTooLarge: 'File is too large! Please upload an image smaller than 2MB.',
    errPickDay: 'Please select at least one available day.',
    errSameTime: 'Primary and secondary time cannot be the same.',
    stepService: 'Service', stepDetails: 'Details', stepPayment: 'Payment',
    btnBack: 'Back', btnNext: 'Next',
    howTitle: 'How it works',
    howSteps: [
      { title: 'Choose a service', desc: 'Pick a critique, a live session or the Mastery Pack, then fill in the booking form.' },
      { title: 'Pay', desc: 'Scan the PromptPay QR and upload your receipt.' },
      { title: 'Get confirmed', desc: "We'll confirm your booking by email within 24 hours." },
      { title: 'Learn', desc: 'Join your live session on Google Meet with your camera on, or receive your critique by email: written in 5 days, video in about 7.' },
    ],
    faqTitle: 'FAQ',
    faqItems: [
      { q: 'What happens after I book?', a: "Once you've paid and uploaded your receipt, we'll confirm your booking by email within 24 hours. If you're signed in, you can also follow its status on your dashboard." },
      { q: 'How do live sessions work?', a: 'Live sessions are held on Google Meet. You need to be able to turn your camera on during the session.' },
      { q: 'Can I reschedule?', a: 'Yes. Please ask to reschedule at least 24 hours before your session. If something comes up on either side, we can move it to another time.' },
      { q: 'How long does a critique take?', a: 'A written critique is delivered within 5 days, and a video critique in about 7 days. Both are sent back by email.' },
      { q: 'Does the Mastery Pack expire?', a: "No. The pack is built around a 4-week plan, but there's no deadline. If something comes up on either side, we can reschedule.", packExpiry: true },
      { q: 'How do onsite sessions work?', a: "We come to you on Saturdays and Sundays: your home or condo, or a public place such as a mall or café. For a public place, tell us the mall or building it's in. The price is per hour plus a travel fee for your area, and you see the final price after entering the location. If you cancel less than 24 hours before, only the session fee is refunded, not the travel fee.", onsiteOnly: true },
      { q: 'Who are the sessions for?', a: 'Anyone who wants to improve their cubing and get advice that helps boost their progress. Sessions are usually in Thai, and we can coach in English too.' },
    ],
    faqMore: 'Still have a question?',
    faqMoreLink: 'Message us on Facebook →',
    youtubeNote: 'Please note: the critique video will be published publicly on our YouTube channel.',
    services: [
      {
        code: 'critique_written', group: 'critique',
        name: 'Written Critique (Video Analysis)',
        desc: [
          'Detailed breakdown of 5 recorded solves.',
          'Identify strengths and inefficiencies',
          'Lookahead and turning analysis',
          'Personalized feedback and improvement guide',
        ],
      },
      {
        code: 'critique_video', group: 'critique', popular: true, publishesVideo: true,
        name: 'Video Critique (Video Analysis)',
        desc: [
          'Detailed breakdown of 5 recorded solves.',
          'Identify strengths and inefficiencies',
          'Lookahead and turning analysis',
          'Ergonomics suggestions',
          'Personalized feedback and improvement tips',
        ],
      },
      {
        code: 'live_30', group: 'live',
        name: 'Live 1-on-1 Session (30-Min)',
        desc: [
          'Interactive coaching via video call.',
          'Real-time solve analysis',
          'Personalized advice on targeted practice drills',
        ],
      },
      {
        code: 'live_60', group: 'live', popular: true,
        name: 'Live 1-on-1 Session (1 Hour)',
        desc: [
          'Interactive coaching via video call.',
          'Real-time solve breakdown',
          'Lookahead drills tailored to your speed',
          'Deep dive into efficiency and ergonomics',
        ],
      },
      {
        code: 'live_60_return', group: 'live',
        name: 'Live 1-on-1 Session (1 Hour) — Return Client',
        desc: [
          'Interactive coaching via video call.',
          'Real-time solve breakdown',
          'Lookahead drills tailored to your speed',
          'Deep dive into efficiency and ergonomics',
          'Exclusive discounted rate for returning clients',
        ],
      },
      {
        code: 'onsite', group: 'onsite',
        name: 'Onsite 1-on-1 Session',
        desc: [
          'In-person coaching at your place or a public place',
          'Hands-on fixes to grip, turning and ergonomics',
          'Saturdays and Sundays, 1, 1.5 or 2 hours',
        ],
      },
      {
        code: 'pack_4', group: 'pack',
        name: 'Mastery Pack Live 1-on-1 (4 Sessions)',
        desc: [
          'Comprehensive progression with a structured 4-week training plan',
          'Weekly check in to track your progress',
          'Focus on all aspects; Algorithm, Ergonomics and Efficiencies.',
        ],
      },
    ],
  },
  th: {
    title: 'โค้ชรูบิกระดับมืออาชีพ',
    subtitle: 'ยกระดับการแก้รูบิคด้วยเทคนิคระดับสูงและการวิเคราะห์เฉพาะบุคคล โดยโค้ชที่มีประสบการณ์การแข่งขันรอบด้าน',
    pricingTitle: 'แพ็กเกจการสอน',
    bookTitle: 'จองเวลาเรียนของคุณ',
    formGoal: 'เป้าหมายหรือสิ่งที่ต้องการเน้นใน session นี้',
    formName: 'ชื่อ-นามสกุล',
    formEmail: 'อีเมล',
    formService: 'เลือกบริการ',
    formButton: 'ยืนยันการจอง',
    paymentInstruction: 'สแกน QR เพื่อชำระเงิน',
    receiptLabel: 'แนบหลักฐานการโอนเงิน (จำเป็น)',
    confirmCheckbox: 'ฉันได้ชำระเงินและแนบหลักฐานเรียบร้อยแล้ว',
    sending: 'กำลังส่ง...',
    bookNow: 'จองเลย',
    perksTitle: 'เข้าสู่ระบบเพื่อรับสิทธิพิเศษ',
    perksDesc: 'ระบบจะกรอกชื่อและอีเมลของคุณอัตโนมัติ',
    perksReturn: p => ` และลูกค้าที่เคยเรียนแล้วจะได้รับส่วนลดพิเศษ ${p} สำหรับคลาส 1 ชั่วโมง`,
    perksSignIn: 'เข้าสู่ระบบ',
    returnLabel: 'ลูกค้าเก่า',
    returnSaved: p => `ประหยัด ${p}`,
    packSaving: p => `ประหยัด ${p}`,
    packSavingDesc: 'เมื่อเทียบกับคลาสรายครั้ง',
    packSavingDescPromo: p => `เมื่อเทียบกับคลาส 1 ชั่วโมงราคาปกติ 4 ครั้ง (4 × ${p})`,
    promoPill: 'โปรโมชันส่งท้ายปี',
    promoHeadline: (single, pack) => `สอนสด 1 ชั่วโมง ${single} · แพ็กเกจเชี่ยวชาญ ${pack}`,
    promoSub: (lastDay, nextStart) => `จองและชำระเงินภายใน ${lastDay} เพื่อรับราคาโปรโมชัน ราคาใหม่เริ่ม ${nextStart}`,
    promoCta: 'จองราคาโปรโมชัน',
    promoBadge: 'โปรโมชัน',
    promoRise: (date, price) => `ตั้งแต่ ${date}: ${price}`,
    promoReturnTitle: 'เคยเรียนกับเราแล้ว?',
    promoReturnBody: p => `ลูกค้าเก่าได้ราคาโปรโมชัน ${p} เช่นกัน`,
    promoTerms: (lastDay, single, pack) => `ราคาโปรโมชันใช้กับการจองที่ชำระเงินภายใน ${lastDay} คลาสรายครั้งต้องใช้ภายใน ${single} และแพ็กเกจเชี่ยวชาญต้องใช้ภายใน ${pack}`,
    promoPackFaq: date => ` แพ็กเกจที่ซื้อในราคาโปรโมชันต้องใช้ให้ครบภายใน ${date}`,
    promoUseByPack: date => `ราคาโปรโมชัน: ต้องเรียนแพ็กเกจเชี่ยวชาญให้ครบทั้ง 4 ครั้งภายใน ${date}`,
    promoUseBySingle: date => `ราคาโปรโมชัน: ต้องใช้สิทธิ์คลาสนี้ภายใน ${date}`,
    promoCardUseBy: date => `เรียนให้ครบ 4 ครั้งภายใน ${date}`,
    previewNote: d => `โหมดตัวอย่าง: แสดงราคาของวันที่ ${d} (เวลาไทย) เห็นเฉพาะเวอร์ชันทดสอบเท่านั้น`,
    errPriceChanged: p => `การจองยังไม่ถูกบันทึก เพราะราคาเปลี่ยนเป็น ${p} ระหว่างที่คุณกำลังจอง หากชำระเงินแล้ว กรุณาทักมาทางเพจ Facebook เราจะช่วยดำเนินการให้`,
    errNotEligible: 'บัญชีนี้ยังใช้ราคาลูกค้าเก่าไม่ได้ กรุณาเลือกคลาส 1 ชั่วโมงราคาปกติ',
    returnTeaser: 'ราคาพิเศษสำหรับลูกค้าเก่า',
    returnTeaserSub: 'ใช้ได้หลังจากเรียนคลาส 1 ชั่วโมงครบแล้ว',
    returnSignIn: 'เข้าสู่ระบบเพื่อตรวจสอบสิทธิ์',
    errOutOfRange: 'สถานที่นี้อยู่นอกพื้นที่ให้บริการสอนนอกสถานที่ กรุณาทักมาทางเพจ Facebook',
    errOnsiteUnavailable: 'ขณะนี้ยังจองคลาสนอกสถานที่ไม่ได้ กรุณาทักมาทางเพจ Facebook',
    errPickLocation: 'กรุณาเลือกระยะเวลาและสถานที่เรียน แล้วรอให้ระบบแสดงราคา',
    tabCritique: 'วิเคราะห์การแก้', tabLive: 'สอนสด', tabPack: 'แพ็กเกจเชี่ยวชาญ', tabOnsite: 'นอกสถานที่',
    perHour: '/ ชม.',
    onsiteDaysNote: 'คลาสนอกสถานที่เปิดสอนเฉพาะวันเสาร์และวันอาทิตย์',
    onsiteTravelNote: '+ ค่าเดินทาง ราคาสุทธิจะแสดงหลังจากระบุสถานที่เรียน',
    onsiteCancel: 'ยกเลิกน้อยกว่า 24 ชั่วโมงก่อนเวลาเรียน: คืนเงินเฉพาะค่าเรียน ไม่คืนค่าเดินทาง',
    onsiteBadge: 'เปิดสอนทั้งออนไลน์และนอกสถานที่',
    sampleTitle: 'ตัวอย่างสิ่งที่คุณจะได้รับ',
    sampleDesc: '**วิดีโอวิเคราะห์**จริงที่ส่งให้ผู้เรียนท่านหนึ่ง ทุกงานจะอยู่ในรูปแบบเดียวกันนี้ และปรับตามการแก้ของคุณเอง',
    sampleBullets: [
      'วิเคราะห์การแก้ทีละรอบอย่างละเอียด',
      'ชี้จุดแข็งและจุดที่เสียเวลาให้เห็นบนหน้าจอ',
      'ฟีดแบ็กเรื่องการมองล่วงหน้า การหมุน และท่าทางการจับลูก',
      'สรุปสิ่งที่ควรฝึกต่อไปอย่างชัดเจน',
    ],
    sampleVideoTitle: 'ตัวอย่างวิดีโอวิเคราะห์การแก้',
    successTitle: 'ได้รับการจองแล้ว!',
    successBody: 'เราจะตรวจสอบการชำระเงินและยืนยันทางอีเมลโดยเร็วที่สุด คุณสามารถติดตามสถานะได้ที่หน้าแดชบอร์ด',
    successAgain: 'จองคลาสอื่นเพิ่ม',
    successDashboard: 'ดูการจองของฉัน',
    errSave: 'เกิดข้อผิดพลาด การจองของคุณยังไม่ถูกบันทึก กรุณาลองใหม่อีกครั้ง หรือทักมาทางเพจ Facebook',
    errFileTooLarge: 'ไฟล์มีขนาดใหญ่เกินไป! กรุณาแนบรูปภาพที่มีขนาดไม่เกิน 2MB',
    errPickDay: 'กรุณาเลือกวันที่สะดวกอย่างน้อย 1 วัน',
    errSameTime: 'เวลาหลักและเวลาสำรองต้องไม่ซ้ำกัน',
    stepService: 'บริการ', stepDetails: 'รายละเอียด', stepPayment: 'ชำระเงิน',
    btnBack: 'ย้อนกลับ', btnNext: 'ถัดไป',
    howTitle: 'ขั้นตอนการใช้บริการ',
    howSteps: [
      { title: 'เลือกบริการ', desc: 'เลือกวิเคราะห์การแก้ สอนสด หรือแพ็กเกจเชี่ยวชาญ แล้วกรอกแบบฟอร์มจอง' },
      { title: 'ชำระเงิน', desc: 'สแกน QR พร้อมเพย์ และแนบหลักฐานการโอน' },
      { title: 'รับการยืนยัน', desc: 'เราจะยืนยันการจองทางอีเมลภายใน 24 ชั่วโมง' },
      { title: 'เริ่มเรียน', desc: 'เรียนสดผ่าน Google Meet โดยเปิดกล้อง หรือรับผลวิเคราะห์ทางอีเมล แบบเขียนภายใน 5 วัน แบบวิดีโอประมาณ 7 วัน' },
    ],
    faqTitle: 'คำถามที่พบบ่อย',
    faqItems: [
      { q: 'หลังจองแล้วเกิดอะไรขึ้นต่อ?', a: 'เมื่อชำระเงินและแนบหลักฐานแล้ว เราจะยืนยันการจองทางอีเมลภายใน 24 ชั่วโมง หากเข้าสู่ระบบไว้ คุณสามารถดูสถานะการจองได้ที่หน้าแดชบอร์ดด้วย' },
      { q: 'คลาสสอนสดทำอย่างไร?', a: 'คลาสสอนสดจัดผ่าน Google Meet ผู้เรียนต้องสามารถเปิดกล้องได้ระหว่างคลาส' },
      { q: 'เลื่อนเวลาเรียนได้ไหม?', a: 'ได้ครับ กรุณาแจ้งขอเลื่อนล่วงหน้าอย่างน้อย 24 ชั่วโมงก่อนเวลาเรียน และหากมีเหตุจำเป็นไม่ว่าฝ่ายใด เราสามารถนัดเวลาใหม่ได้' },
      { q: 'วิเคราะห์การแก้ใช้เวลานานแค่ไหน?', a: 'แบบเขียนใช้เวลาไม่เกิน 5 วัน แบบวิดีโอประมาณ 7 วัน ส่งกลับทางอีเมลทั้งสองแบบ' },
      { q: 'แพ็กเกจเชี่ยวชาญมีวันหมดอายุไหม?', a: 'ไม่มีครับ แพ็กเกจออกแบบเป็นแผน 4 สัปดาห์ แต่ไม่มีกำหนดหมดอายุ หากมีเหตุจำเป็นไม่ว่าฝ่ายใด สามารถเลื่อนนัดได้', packExpiry: true },
      { q: 'คลาสนอกสถานที่เป็นอย่างไร?', a: 'โค้ชเดินทางไปสอนถึงที่ในวันเสาร์และวันอาทิตย์ ทั้งบ้าน คอนโด หรือสถานที่สาธารณะ เช่น ห้างหรือคาเฟ่ หากเป็นสถานที่สาธารณะ กรุณาระบุชื่อห้างหรืออาคาร ราคาคิดเป็นรายชั่วโมงบวกค่าเดินทางตามพื้นที่ และจะแสดงราคาสุทธิหลังระบุสถานที่ หากยกเลิกน้อยกว่า 24 ชั่วโมงก่อนเวลาเรียน จะคืนเงินเฉพาะค่าเรียน ไม่คืนค่าเดินทาง', onsiteOnly: true },
      { q: 'เหมาะกับใคร?', a: 'เหมาะกับทุกคนที่อยากพัฒนาการแก้รูบิกและต้องการคำแนะนำที่ช่วยให้ก้าวหน้าเร็วขึ้น โดยปกติสอนเป็นภาษาไทย และเราสามารถสอนเป็นภาษาอังกฤษได้เช่นกัน' },
    ],
    faqMore: 'ยังมีคำถามอีกไหม?',
    faqMoreLink: 'ทักแชทหาเราทาง Facebook →',
    youtubeNote: 'โปรดทราบ: วิดีโอวิเคราะห์จะถูกเผยแพร่เป็นสาธารณะบนช่อง YouTube ของเรา',
    services: [
      {
        code: 'critique_written', group: 'critique',
        name: 'ตรวจการแก้แบบเขียน (Video Analysis)',
        desc: [
          'วิเคราะห์การแก้ 5 รอบแบบละเอียด',
          'ชี้ให้เห็นจุดแข็งและจุดที่พัฒนาได้',
          'วิเคราะห์ความสามารถในการมองล่วงหน้าและการหมุน',
          'ให้คำแนะนำและแนวทางการฝึกฝนที่เฉพาะเจาะจง',
        ],
      },
      {
        code: 'critique_video', group: 'critique', popular: true, publishesVideo: true,
        name: 'ตรวจการแก้แบบวิดีโอ (Video Analysis)',
        desc: [
          'วิเคราะห์การแก้ 5 รอบแบบละเอียด',
          'ชี้ให้เห็นจุดแข็งและจุดที่พัฒนาได้',
          'วิเคราะห์ความสามารถในการมองล่วงหน้าและการหมุน',
          'แนะนำวิธีการหมุนที่เสริมความคล่องตัวยิ่งขึ้น',
          'ให้คำแนะนำและแนวทางการฝึกฝนที่เฉพาะเจาะจง',
        ],
      },
      {
        code: 'live_30', group: 'live',
        name: 'สอนสดตัวต่อตัว (30 นาที)',
        desc: [
          'เรียนสดผ่านวิดีโอคอล',
          'วิเคราะห์การแก้โจทย์ทันที',
          'ให้คำแนะนำในการฝึกเฉพาะส่วนสำหรับคุณ',
        ],
      },
      {
        code: 'live_60', group: 'live', popular: true,
        name: 'สอนสดตัวต่อตัว (1 ชั่วโมง)',
        desc: [
          'เรียนสดเน้นเนื้อหาเจาะลึก',
          'วิเคราะห์การแก้โจทย์ทันที',
          'ฝึกการมองล่วงหน้าตามระดับความเหมาะสม',
          'เจาะลึกประสิทธิภาพและความคล่องตัวการหมุน',
        ],
      },
      {
        code: 'live_60_return', group: 'live',
        name: 'สอนสดตัวต่อตัว (1 ชั่วโมง) — ลูกค้าเก่า',
        desc: [
          'เรียนสดเน้นเนื้อหาเจาะลึก',
          'วิเคราะห์การแก้โจทย์ทันที',
          'ฝึกการมองล่วงหน้าตามระดับความเหมาะสม',
          'เจาะลึกประสิทธิภาพและความคล่องตัวการหมุน',
          'ราคาพิเศษสำหรับลูกค้าที่เคยเรียนมาแล้ว',
        ],
      },
      {
        code: 'onsite', group: 'onsite',
        name: 'สอนตัวต่อตัวนอกสถานที่',
        desc: [
          'โค้ชไปสอนถึงที่พักของคุณ หรือสถานที่สาธารณะ',
          'ปรับท่าจับ การหมุน และความคล่องตัวแบบตัวต่อตัว',
          'เสาร์และอาทิตย์ เลือกได้ 1, 1.5 หรือ 2 ชั่วโมง',
        ],
      },
      {
        code: 'pack_4', group: 'pack',
        name: 'แพ็กเกจเชี่ยวชาญ สอนสดตัวต่อตัว (4 ครั้ง)',
        desc: [
          'แผนการฝึกซ้อมต่อเนื่อง 4 สัปดาห์ เพื่อการพัฒนาที่เห็นผล',
          'ติดตามผลรายสัปดาห์เพื่อเช็คการฝึกซ้อม',
          'ให้ความสำคัญรอบด้านไม่ว่าจะเป็นสูตรที่ใช้ วิธีการหมุนที่คล่องตัว และ ประสิทธิภาพในการแก้',
        ],
      },
    ],
  },
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateTimes(startHour: number): string[] {
  const opts: string[] = []
  for (let h = startHour; h <= 23; h++) {
    for (const m of ['00', '30']) {
      opts.push(`${String(h).padStart(2, '0')}:${m}`)
    }
  }
  return opts
}

// Turns **text** into bold text
function renderBold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1
      ? <strong key={i} className="font-bold text-neutral-900 dark:text-white">{part}</strong>
      : part
  )
}

async function compressImage(file: File, maxWidth = 1000, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target!.result as string
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height
        if (width > maxWidth) { height = (maxWidth / width) * height; width = maxWidth }
        canvas.width = width; canvas.height = height
        canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality).split(',')[1])
      }
      img.onerror = reject
    }
    reader.onerror = reject
  })
}

async function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
  })
}

// ─── Collapsible row: title + / − , tap to open and tap again to close ──────

function Disclosure({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <details
      id={id}
      className="group rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm dark:shadow-none scroll-mt-28"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-6 py-5 text-lg font-bold text-neutral-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <span aria-hidden="true" className="shrink-0 text-2xl leading-none text-indigo-600 dark:text-indigo-400">
          <span className="group-open:hidden">+</span>
          <span className="hidden group-open:inline">−</span>
        </span>
      </summary>
      <div className="px-6 pb-6">{children}</div>
    </details>
  )
}

// ─── Progress bar ─────────────────────────────────────────────────────────────

type ProgressMode = 1 | 2 | 3

interface ProgressBarProps {
  mode: ProgressMode
  currentStep: number
  labels: { service: string; details: string; payment: string }
}

function ProgressBar({ mode, currentStep, labels: l }: ProgressBarProps) {
  const stepsMap = mode === 1 ? [1] : mode === 2 ? [1, 3] : [1, 2, 3]
  const labels   = mode === 1 ? [l.service] : mode === 2 ? [l.service, l.payment] : [l.service, l.details, l.payment]
  const cols     = mode === 1 ? 'grid-cols-1' : mode === 2 ? 'grid-cols-2' : 'grid-cols-3'

  return (
    <div className="mb-12">
      <div className={`grid ${cols} gap-3`}>
        {stepsMap.map((stepNum) => {
          let color = 'bg-neutral-200 dark:bg-neutral-800'
          if (stepNum < currentStep) color = 'bg-indigo-500/60'
          if (stepNum === currentStep) color = 'bg-indigo-600'
          return (
            <div key={stepNum} className={`h-2 rounded-full transition-colors duration-300 ${color}`} />
          )
        })}
      </div>
      <div className={`grid ${cols} gap-3 mt-3 text-xs text-neutral-500`}>
        {labels.map((label, i) => (
          <div key={label} className={i === 0 ? 'text-left' : i === labels.length - 1 ? 'text-right' : 'text-center'}>
            {label}
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CoachingClient({ pricing, pricingPreview, onsiteAvailable }: {
  pricing: PricingSnapshot
  pricingPreview: string | null   // set only on preview/local builds via ?pricingDate=
  onsiteAvailable: boolean        // travel tiers are configured on the server
}) {
  const { lang } = useLang()
  const trans = translations[lang]
  const c = cnt[lang]
  const revealRef = useScrollReveal()

  // Pricing (decided on the server)
  const { prices, compareAt, next, promo } = pricing
  const dates = pricing.labels[lang === 'th' ? 'th' : 'en']
  const fmt = formatBaht
  const returnDiscount = prices.live_60 - prices.live_60_return   // 0 during the promo
  const regularSingle = compareAt.live_60 ?? prices.live_60
  const packSaving = 4 * regularSingle - prices.pack_4

  // Auth state
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [hasPreviousSession, setHasPreviousSession] = useState(false)

  // Form state
  const [currentStep, setCurrentStep] = useState(1)
  const [selectedService, setSelectedService] = useState('')
  const [videoLink, setVideoLink] = useState('')
  const [wcaEvent, setWcaEvent] = useState('')
  const [selectedDays, setSelectedDays] = useState<string[]>([])
  const [preferredTime, setPreferredTime] = useState('')
  const [secondaryTime, setSecondaryTime] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [goal, setGoal] = useState('')
  const [paymentConfirmed, setPaymentConfirmed] = useState(false)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [cachedReceipt, setCachedReceipt] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [onsite, setOnsite] = useState<OnsiteState>(EMPTY_ONSITE)

  // UI state
  const [activeTab, setActiveTab] = useState<TabId>('critique')
  const [submitted, setSubmitted] = useState(false)
  const [daysError, setDaysError] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'error' | 'success' } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(msg: string, type: 'error' | 'success' = 'error') {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), 5000)
  }

  const bookSectionRef = useRef<HTMLElement>(null)

  // Derived
  // selectedService holds a ServiceCode ('' = none), so switching language keeps the choice.
  const selectedCode = selectedService ? (selectedService as ServiceCode) : null
  const isCritique = selectedCode ? isCritiqueCode(selectedCode) : false
  const isOnsite = selectedCode ? isOnsiteCode(selectedCode) : false
  const publishesVideo = trans.services.find(s => s.code === selectedService)?.publishesVideo === true
  const progressMode: ProgressMode = !selectedService ? 1 : isCritique ? 2 : 3
  // Onsite: the total the server quoted for the chosen place and length.
  const selectedAmount = !selectedCode ? null
    : isOnsite ? (onsite.quote.status === 'ok' ? onsite.quote.total : null)
    : prices[selectedCode]
  const qrSrc = selectedAmount ? `https://promptpay.io/0868545948/${selectedAmount}.png` : '/image/qr_payment.jpeg'

  // Days the student can pick: onsite is weekends only
  const dayOptions = isOnsite ? DAYS.filter(d => isOnsiteDay(d.value)) : DAYS

  // Time options
  const hasWeekend = selectedDays.some(d => d === 'Sat' || d === 'Sun')
  const hasWeekday = selectedDays.some(d => d === 'Mon' || d === 'Fri')
  const timeStartHour = hasWeekend && !hasWeekday ? 14 : 19
  const timeOptions = generateTimes(timeStartHour)

  // Return-client rate: only for eligible accounts, and only while it's actually cheaper
  const returnRateAvailable = returnDiscount > 0
  const returnEligible = isLoggedIn && hasPreviousSession && returnRateAvailable
  // Services visible in the booking dropdown
  const visibleServices = trans.services.filter(
    s => (s.code !== 'live_60_return' || returnEligible) && (s.code !== 'onsite' || onsiteAvailable)
  )
  const tabs = TABS.filter(tab => tab.id !== 'onsite' || onsiteAvailable)
  // Cards shown in the pricing grid for the active tab
  const cardServices = trans.services.filter(
    s => s.code !== 'live_60_return' && s.group === activeTab
  )

  // Auth + previous session check
  useEffect(() => {
    getUser().then(async user => {
      if (!user) return
      setIsLoggedIn(true)
      if (!name) setName(user.user_metadata?.full_name || '')
      if (!email) setEmail(user.email || '')

      // Check for a confirmed or completed 1-hr session (older bookings may be saved under the Thai name)
      const { data } = await supabase
        .from('coaching_bookings')
        .select('id')
        .eq('user_id', user.id)
        .or('service.ilike.%1 Hour%,service.ilike.%1 ชั่วโมง%')
        .in('status', ['confirmed', 'completed'])
        .limit(1)

      setHasPreviousSession((data?.length ?? 0) > 0)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset invalid times when days change
  useEffect(() => {
    const startH = selectedDays.some(d => d === 'Sat' || d === 'Sun') ? 14 : 19
    if (preferredTime && parseInt(preferredTime.split(':')[0]) < startH) setPreferredTime('')
    if (secondaryTime && parseInt(secondaryTime.split(':')[0]) < startH) setSecondaryTime('')
  }, [selectedDays]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    setReceiptFile(file)
    if (!file) { setCachedReceipt(''); return }
    if (file.type.startsWith('image/')) {
      setCachedReceipt(await compressImage(file, 1000, 0.7))
    } else {
      setCachedReceipt(await toBase64(file))
    }
  }

  function goToStep(target: number) {
    let step = target
    if (step === 2 && isCritique) step = 3
    setCurrentStep(step)
  }

  function scrollToBooking(code: ServiceCode) {
    setSubmitted(false)
    setSelectedService(code)
    setCurrentStep(1)
    bookSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return

    const MAX_SIZE = 2 * 1024 * 1024
    if (receiptFile && receiptFile.size > MAX_SIZE) { showToast(trans.errFileTooLarge); return }
    if (!isCritique && selectedDays.length === 0)   { showToast(trans.errPickDay); return }
    if (isOnsite && !onsiteReady(onsite))            { showToast(trans.errPickLocation); return }
    if (!selectedCode || selectedAmount === null) return

    setSubmitting(true)

    try {
      // Send the login token (if any) so the server can link the booking and check the return-client rate.
      const { data: { session } } = await supabase.auth.getSession()
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`

      // The server re-checks the price, saves the booking, then notifies Apps Script.
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          serviceCode:    selectedCode,
          expectedAmount: selectedAmount,          // what the QR showed; the server must agree
          pricingDate:    pricingPreview ?? undefined,
          name, email,
          videoLink:      isCritique ? videoLink : undefined,
          wcaEvent:       isCritique ? undefined : wcaEvent,
          availableDays:  isCritique ? undefined : selectedDays,
          preferredTime:  isCritique ? undefined : preferredTime,
          secondaryTime:  isCritique ? undefined : secondaryTime,
          goal:           isCritique ? undefined : goal,
          ...(isOnsite && onsite.place ? {
            durationHours:   onsite.hours,
            locationType:    onsite.locationType,
            placeName:       onsite.locationType === 'public' ? onsite.placeName.trim() : undefined,
            locationAddress: onsite.place.label,
            locationLat:     onsite.place.lat,
            locationLng:     onsite.place.lng,
            locationNotes:   onsite.notes.trim() || undefined,
          } : {}),
          receiptData:    cachedReceipt,
          receiptName:    receiptFile ? receiptFile.name.replace(/\.[^/.]+$/, '.jpg') : 'receipt.jpg',
        }),
      })
      const result = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; amount?: number }

      if (!res.ok || !result.ok) {
        console.error('Booking save failed:', res.status, result)
        if (result.error === 'price_changed' && typeof result.amount === 'number') {
          showToast(trans.errPriceChanged(fmt(result.amount)))
        } else if (result.error === 'out_of_range') {
          showToast(trans.errOutOfRange)
        } else if (result.error === 'onsite_unavailable') {
          showToast(trans.errOnsiteUnavailable)
        } else if (result.error === 'not_eligible') {
          showToast(trans.errNotEligible)
        } else {
          showToast(trans.errSave)
        }
        return                       // keep the form filled in, no success UI
      }

      // Only now show success and reset
      setSubmitted(true)
      setDaysError(false)
      setSelectedService(''); setVideoLink(''); setWcaEvent(''); setSelectedDays([])
      setPreferredTime(''); setSecondaryTime(''); setGoal(''); setOnsite(EMPTY_ONSITE)
      setPaymentConfirmed(false); setReceiptFile(null); setCachedReceipt('')
      setCurrentStep(1)
      bookSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
    } catch (err) {
      console.error('Booking error:', err)
      showToast(trans.errSave)
    } finally {
      setSubmitting(false)
    }
  }

  const inputCls = 'w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 p-4 rounded-xl focus:border-indigo-500 outline-none text-neutral-900 dark:text-white placeholder-neutral-500 transition'

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div ref={revealRef} className="bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100 selection:bg-indigo-500/30 transition-colors">

      {/* ── Hero ── */}
      <section className="relative pt-32 pb-24 px-6 text-center">
        <div className="absolute inset-x-0 top-0 h-96 bg-indigo-600/10 blur-[120px] rounded-full -z-10" />
        <div className="max-w-4xl mx-auto">
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-8 text-neutral-900 dark:text-white">{trans.title}</h1>
          <p className="text-neutral-600 dark:text-neutral-400 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed">{trans.subtitle}</p>
        </div>
      </section>

      {/* ── Why Me ── */}
      <section id="why-me" className="py-24 px-6 bg-neutral-100 dark:bg-neutral-900/30">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="relative reveal">
              <div className="absolute -inset-4 bg-indigo-600/20 blur-2xl rounded-full -z-10" />
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-2 rounded-3xl overflow-hidden shadow-sm dark:shadow-none">
                <img
                  src="/image/coach_profile1.jpg"
                  alt="Coach"
                  className="w-full aspect-[4/5] object-cover rounded-2xl mb-8"
                />
                <div className="p-6">
                  <h2 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">
                    {lang === 'th' ? 'ณัฐภัทร มาทานี' : 'Natthaphat Mahtani'}
                  </h2>
                  <p className="text-indigo-600 dark:text-indigo-500 font-semibold mb-6">
                    {lang === 'th' ? 'นักแข่งที่มีความสามารถรอบด้านมากที่สุดในไทย' : "Thailand's best All-rounder"}
                  </p>
                  <div className="space-y-4">
                    <h4 className="text-sm uppercase tracking-widest text-neutral-500 font-bold">
                      {lang === 'th' ? 'ผลงานโดดเด่น' : 'Achievement Highlights'}
                    </h4>
                    <ul className="space-y-3">
                      <li className="flex items-start gap-3 text-neutral-700 dark:text-neutral-300">
                        <span className="text-indigo-500">🏆</span>
                        <p className="leading-relaxed">
                          {lang === 'th' ? 'สถิติรูบิก 3x3 เวลาเร็วที่สุดเคยเป็นอันดับ 9 ของโลก' : '3x3 single peak ranking 9th global'}
                        </p>
                      </li>
                      <li className="flex items-center gap-3 text-neutral-700 dark:text-neutral-300">
                        <span className="text-indigo-500">🏅</span>
                        <p className="leading-relaxed">
                          {lang === 'th' ? 'เข้ารอบชิงในงานแข่งระดับทวีป' : 'Finalist in Continental Championship'}
                        </p>
                      </li>
                      <li className="flex items-center gap-3 text-neutral-700 dark:text-neutral-300">
                        <span className="text-indigo-500">⏱️</span>
                        <p className="leading-relaxed">
                          {lang === 'th' ? 'ประสบการณ์กว่า 10 ปี' : '10+ years experience'}
                        </p>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="reveal">
              <h2 className="text-4xl md:text-5xl font-bold mb-8 text-neutral-900 dark:text-white">
                {c.whyMeTitle.replace('?', '')} <span className="text-indigo-500">?</span>
              </h2>
              <div className="space-y-8">
                {c.whyMeBenefits.map((b, i) => (
                  <div key={i} className="flex gap-6">
                    <div className="flex-shrink-0 w-12 h-12 bg-indigo-100 dark:bg-indigo-600/10 border border-indigo-200 dark:border-indigo-500/20 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-500 text-xl">
                      {['🧩', '🔍', '🏗️', '🎯'][i]}
                    </div>
                    <div>
                      <h3 className="text-xl font-bold mb-2 text-neutral-900 dark:text-white">{b.title}</h3>
                      <p className="text-neutral-600 dark:text-neutral-400">{b.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-12 p-6 bg-indigo-100 dark:bg-indigo-600/10 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl inline-block">
                <p className="text-indigo-700 dark:text-indigo-400 font-bold">
                  {onsiteAvailable ? trans.onsiteBadge : lang === 'th' ? 'เปิดสอนแบบคลาสออนไลน์' : 'Online Sessions Available'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Testimonials ── */}
      <section id="testimonials" className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <h2 className="reveal text-3xl font-bold mb-12 text-center">
            {lang === 'th' ? 'รีวิวจากผู้เรียน' : 'What Clients Say'}
          </h2>
          <div className="reveal">
            <TestimonialsStack testimonials={testimonials} lang={lang} />
          </div>
        </div>
      </section>

      {/* ── Sign-in perks banner (logged-out only) ── */}
      {!isLoggedIn && (
        <div className="max-w-6xl mx-auto px-6 pt-16 -mb-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-indigo-500/10 border border-indigo-500/30 rounded-2xl px-6 py-5">
            <div className="flex items-center gap-3 flex-1">
              <span className="text-2xl shrink-0">🔐</span>
              <div>
                <p className="font-bold text-indigo-700 dark:text-indigo-300 mb-0.5">{trans.perksTitle}</p>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {trans.perksDesc}{returnRateAvailable && trans.perksReturn(fmt(prices.live_60_return))}
                </p>
              </div>
            </div>
            <Link
              href="/login?next=/coaching"
              className="shrink-0 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-bold transition active:scale-95 whitespace-nowrap"
            >
              {trans.perksSignIn}
            </Link>
          </div>
        </div>
      )}

      {/* ── How it works ── */}
      <section id="how-it-works" className="pt-16 px-6">
        <div className="reveal max-w-4xl mx-auto">
          <Disclosure title={trans.howTitle}>
            <ol className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {trans.howSteps.map((st, i) => (
                <li key={i} className="flex md:flex-col gap-4">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 flex items-center justify-center font-bold text-sm">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-bold text-neutral-900 dark:text-white mb-1">{st.title}</h3>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{st.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Disclosure>
        </div>
      </section>

      {/* ── Pricing ── */}
      <section id="pricing" className="py-24 px-6 bg-neutral-50 dark:bg-transparent">
        <div className="max-w-6xl mx-auto">
          {pricingPreview && (
            <p className="mb-6 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-center text-sm text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-200">
              {trans.previewNote(pricingPreview)}
            </p>
          )}

          {/* Year-end promo banner (only while the promo period is active) */}
          {promo && (
            <div className="mb-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-amber-400/60 bg-amber-50 px-6 py-5 dark:border-amber-400/45 dark:bg-amber-400/10">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-stone-900">
                    {trans.promoPill}
                  </span>
                  <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                    {dates.promoStart} – {dates.promoLastDay}
                  </span>
                </div>
                <p className="text-xl font-bold text-neutral-900 dark:text-white">
                  {trans.promoHeadline(fmt(prices.live_60), fmt(prices.pack_4))}
                </p>
                <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
                  {trans.promoSub(dates.promoLastDay, dates.nextStart)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => scrollToBooking('live_60')}
                className="shrink-0 min-h-11 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-stone-900 transition hover:bg-amber-300 active:scale-95"
              >
                {trans.promoCta}
              </button>
            </div>
          )}

          <h2 className="reveal text-3xl font-bold mb-10 text-center text-neutral-900 dark:text-white">{trans.pricingTitle}</h2>

          {/* Tabs */}
          <div className="flex justify-center mb-14">
            <div role="tablist" className="inline-flex p-1 rounded-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 max-w-full overflow-x-auto">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 sm:px-6 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition ${
                    activeTab === tab.id
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-indigo-500'
                  }`}
                >
                  {trans[tab.label]}
                </button>
              ))}
            </div>
          </div>

          {/* Sample critique (Critique tab only) */}
          {activeTab === 'critique' && (
            <div id="sample" className="mb-14 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center max-w-5xl mx-auto scroll-mt-28">
              <YouTubeLite id="x9NCbZh0yaI" title={trans.sampleVideoTitle} />
              <div>
                <h3 className="text-2xl font-bold mb-3 text-neutral-900 dark:text-white">{trans.sampleTitle}</h3>
                <p className="text-neutral-600 dark:text-neutral-400 mb-5 leading-relaxed">{renderBold(trans.sampleDesc)}</p>
                <ul className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
                  {trans.sampleBullets.map((b, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-bold mt-[2px] text-indigo-600 dark:text-indigo-400">✔</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Cards */}
          <div className="flex flex-wrap justify-center gap-8">
            {cardServices.map(s => {
              const isMastery = s.group === 'pack'
              const price = prices[s.code]
              const oldPrice = compareAt[s.code]                       // set only for promo-discounted services
              const isPromo = oldPrice !== undefined
              const discountPct = isPromo ? Math.round((1 - price / oldPrice) * 100) : 0
              const nextPrice = next ? next[s.code] : null
              const showVariant = s.code === 'live_60' && returnEligible
              const showPromoReturnNote = s.code === 'live_60' && promo && !returnRateAvailable

              return (
                <div
                  key={s.code}
                  className={`relative w-full md:w-[calc(50%-1rem)] lg:max-w-md bg-white dark:bg-neutral-900 border ${
                    isPromo
                      ? 'border-amber-400/80 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
                      : s.popular
                      ? 'border-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.2)]'
                      : isMastery
                      ? 'border-green-500/50 shadow-[0_0_20px_rgba(34,197,94,0.15)]'
                      : 'border-neutral-200 dark:border-neutral-800'
                  } p-8 rounded-2xl hover:border-indigo-500 transition duration-300 flex flex-col justify-between`}
                >
                  {s.popular && (
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-widest py-1 px-3 rounded-full shadow-lg">
                      Most Popular
                    </div>
                  )}
                  {isPromo ? (
                    <div className="absolute -top-4 right-4 bg-amber-400 text-stone-900 text-[10px] font-extrabold uppercase tracking-widest py-1 px-3 rounded-full shadow-lg">
                      {trans.promoBadge}
                    </div>
                  ) : isMastery && packSaving > 0 && (
                    <div className="absolute -top-4 right-4 bg-green-500 text-white text-[10px] font-bold uppercase tracking-widest py-1 px-3 rounded-full shadow-lg">
                      {trans.packSaving(fmt(packSaving))}
                    </div>
                  )}

                  <div>
                    <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-4 min-h-[64px]">{s.name}</h3>
                    <ul className="text-neutral-600 dark:text-neutral-400 text-sm mb-6 space-y-2">
                      {s.desc.map((f, j) => (
                        <li key={j} className="flex items-start gap-2">
                          <span className="font-bold mt-[2px] text-indigo-600 dark:text-indigo-400">✔</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-auto">
                    <div className="mb-6">
                      {isPromo && (
                        <div className="mb-1 flex items-center gap-2.5">
                          <span className="text-lg text-neutral-500 dark:text-neutral-400 line-through decoration-2">{fmt(oldPrice)}</span>
                          <span className="rounded-md bg-amber-300 px-2 py-0.5 text-xs font-bold text-stone-900">-{discountPct}%</span>
                        </div>
                      )}
                      <div className={`text-3xl font-bold ${isPromo ? 'text-amber-600 dark:text-amber-300' : 'text-indigo-600 dark:text-indigo-400'}`}>
                        {fmt(price)}
                        {s.code === 'onsite' && <span className="text-base font-semibold text-neutral-500"> {trans.perHour}</span>}
                      </div>
                      {s.code === 'onsite' && (
                        <div className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{trans.onsiteTravelNote}</div>
                      )}
                      {isMastery && packSaving > 0 && (
                        <div className="text-sm text-green-600 dark:text-green-400 font-semibold mt-1">
                          {trans.packSaving(fmt(packSaving))}{' '}
                          {isPromo ? trans.packSavingDescPromo(fmt(regularSingle)) : trans.packSavingDesc}
                        </div>
                      )}
                      {isMastery && isPromo && (
                        <div className="text-sm font-semibold text-amber-700 dark:text-amber-300 mt-1">
                          {trans.promoCardUseBy(dates.useByPack)}
                        </div>
                      )}
                      {nextPrice !== null && nextPrice !== price && (
                        <div className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                          {trans.promoRise(dates.nextStart, fmt(nextPrice))}
                        </div>
                      )}
                    </div>

                    {/* During the promo, returning clients pay the promo price too */}
                    {showPromoReturnNote && (
                      <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-3 text-xs">
                        <p className="font-bold text-emerald-700 dark:text-emerald-300">{trans.promoReturnTitle}</p>
                        <p className="text-emerald-600 dark:text-emerald-400">{trans.promoReturnBody(fmt(prices.live_60))}</p>
                      </div>
                    )}

                    {/* Return-client variant strip (only when eligible) */}
                    {showVariant && (
                      <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-3 flex items-center justify-between gap-3">
                        <div className="text-xs">
                          <p className="font-bold text-emerald-700 dark:text-emerald-300">⭐ {trans.returnLabel}</p>
                          <p className="text-emerald-600 dark:text-emerald-400">
                            {fmt(prices.live_60_return)} · {trans.returnSaved(fmt(returnDiscount))}
                          </p>
                        </div>
                        <button
                          onClick={() => scrollToBooking('live_60_return')}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition active:scale-95"
                        >
                          {trans.bookNow}
                        </button>
                      </div>
                    )}

                    <button
                      onClick={() => scrollToBooking(s.code)}
                      className={`w-full py-3 font-bold rounded-xl transition-colors shadow-lg active:scale-95 ${
                        isPromo
                          ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          : 'bg-neutral-100 hover:bg-indigo-600 text-neutral-900 hover:text-white dark:bg-neutral-800 dark:hover:bg-indigo-600 dark:text-white'
                      }`}
                    >
                      {trans.bookNow}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Locked return-rate hint (Live tab, not yet eligible) */}
          {activeTab === 'live' && returnRateAvailable && !(isLoggedIn && hasPreviousSession) && (
            <p className="mt-10 text-center text-sm text-neutral-500">
              🔒 {trans.returnLabel} · {fmt(prices.live_60_return)} —{' '}
              {isLoggedIn ? (
                lang === 'en'
                  ? 'complete a 1-hr session to unlock'
                  : 'เรียนคลาส 1 ชั่วโมงให้ครบก่อนเพื่อปลดล็อกราคานี้'
              ) : (
                <Link href="/login?next=/coaching" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                  {trans.returnSignIn}
                </Link>
              )}
            </p>
          )}

          {promo && (
            <p className="mt-10 mx-auto max-w-2xl text-center text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
              {trans.promoTerms(dates.promoLastDay, dates.useBySingle, dates.useByPack)}
            </p>
          )}
        </div>
      </section>

      {/* ── Booking form ── */}
      <section id="book" ref={bookSectionRef} className="py-24 px-6 bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-900">
        <div className="max-w-3xl mx-auto">
          <h2 className="reveal text-3xl font-bold mb-12 text-center text-neutral-900 dark:text-white">{trans.bookTitle}</h2>

          {submitted ? (
            /* ── Success screen ── */
            <div className="text-center bg-white dark:bg-neutral-900 border border-emerald-500/40 rounded-2xl p-10 shadow-sm dark:shadow-none">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 flex items-center justify-center">
                <svg className="w-8 h-8 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold mb-3 text-neutral-900 dark:text-white">{trans.successTitle}</h3>
              <p className="text-neutral-600 dark:text-neutral-400 max-w-md mx-auto mb-8 leading-relaxed">{trans.successBody}</p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                {isLoggedIn && (
                  <Link href="/dashboard" className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition">
                    {trans.successDashboard}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="px-6 py-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white font-bold text-sm transition"
                >
                  {trans.successAgain}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => {
              e.preventDefault()
              if (currentStep === 1) { goToStep(2); return }
              if (currentStep === 2) {
                if (isOnsite && !onsiteReady(onsite)) {
                  showToast(trans.errPickLocation)
                  return
                }
                if (selectedDays.length === 0) {
                  setDaysError(true)
                  showToast(trans.errPickDay)
                  document.getElementById('days-group')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  return
                }
                goToStep(3)
                return
              }
              handleSubmit(e)
            }}>
              <ProgressBar
                mode={progressMode}
                currentStep={currentStep}
                labels={{ service: trans.stepService, details: trans.stepDetails, payment: trans.stepPayment }}
              />

              {/* ── Step 1: Service selection ── */}
              {currentStep === 1 && (
                <div className="space-y-6">
                  <select
                    required
                    value={selectedService}
                    onChange={e => {
                      setSelectedService(e.target.value)
                      setVideoLink(''); setWcaEvent(''); setSelectedDays([])
                      setPreferredTime(''); setSecondaryTime(''); setGoal(''); setOnsite(EMPTY_ONSITE)
                      setPaymentConfirmed(false)
                    }}
                    className={inputCls}
                  >
                    <option value="" disabled>{trans.formService}</option>
                    {/* Only show returning-client option if eligible */}
                    {visibleServices.map(s => (
                      <option key={s.code} value={s.code}>
                        {s.name} - {fmt(prices[s.code])}{s.code === 'onsite' ? ` ${trans.perHour}` : ''}{compareAt[s.code] !== undefined ? ` (${trans.promoBadge})` : ''}
                      </option>
                    ))}
                  </select>

                  {isCritique && selectedService && (
                    <div>
                      <label className="block mb-2 text-neutral-600 dark:text-neutral-400">🔗 Video Link of your Solves</label>
                      <input
                        type="url"
                        value={videoLink}
                        onChange={e => setVideoLink(e.target.value)}
                        placeholder="YouTube/Drive link"
                        required
                        className={inputCls}
                      />
                      {publishesVideo && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <span aria-hidden="true">📺</span>
                          <span>{trans.youtubeNote}</span>
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!selectedService}
                    className="w-full bg-indigo-600 text-white font-bold py-4 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-indigo-700 transition"
                  >
                    {trans.btnNext}
                  </button>
                </div>
              )}

              {/* ── Step 2: Logistics (live sessions only) ── */}
              {currentStep === 2 && (
                <div className="space-y-6">
                  {isOnsite && (
                    <OnsiteLocation
                      value={onsite}
                      onChange={setOnsite}
                      lang={lang === 'th' ? 'th' : 'en'}
                      pricingDate={pricingPreview}
                      inputCls={inputCls}
                    />
                  )}
                  <div>
                    <label className="block mb-2 text-neutral-600 dark:text-neutral-400">🏆 WCA Event</label>
                    <select required value={wcaEvent} onChange={e => setWcaEvent(e.target.value)} className={inputCls}>
                      <option value="">{lang === 'th' ? 'เลือกประเภท' : 'Select event'}</option>
                      {WCA_EVENTS.map(ev => <option key={ev}>{ev}</option>)}
                    </select>
                  </div>

                  <div id="days-group">
                    <label className="block mb-3 text-neutral-600 dark:text-neutral-400">
                      {lang === 'th' ? '📅 วันที่สะดวก (กรุณาเลือกอย่างน้อย 1 วัน)' : '📅 Available Day (select all that applies)'}
                    </label>
                    <div className={`flex flex-wrap gap-3 rounded-2xl ${daysError ? 'ring-2 ring-red-500/60 p-2 -m-2' : ''}`}>
                      {dayOptions.map(day => (
                        <label key={day.value} className="cursor-pointer">
                          <input
                            type="checkbox"
                            value={day.value}
                            checked={selectedDays.includes(day.value)}
                            onChange={e => {
                              setDaysError(false)
                              setSelectedDays(prev =>
                                e.target.checked ? [...prev, day.value] : prev.filter(d => d !== day.value)
                              )
                            }}
                            className="hidden peer"
                          />
                          <span className="px-5 py-3 rounded-full bg-neutral-200 text-neutral-700 peer-checked:bg-indigo-600 peer-checked:text-white dark:bg-neutral-800 dark:text-neutral-200 dark:peer-checked:bg-indigo-600 dark:peer-checked:text-white text-sm select-none inline-block transition-colors">
                            {lang === 'th' ? day.th : day.en}
                          </span>
                        </label>
                      ))}
                    </div>
                    {isOnsite && (
                      <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">{trans.onsiteDaysNote}</p>
                    )}
                    {daysError && (
                      <p className="mt-3 text-sm text-red-500 dark:text-red-400">{trans.errPickDay}</p>
                    )}
                  </div>

                  <div className="space-y-6">
                    <div>
                      <label className="block mb-2 text-neutral-600 dark:text-neutral-400">
                        {lang === 'th' ? '⏰ เวลาที่สะดวกที่สุด' : '⏰ Most Preferred Starting Time'}
                      </label>
                      <select
                        required value={preferredTime}
                        onChange={e => {
                          const val = e.target.value
                          if (val && val === secondaryTime) { showToast(trans.errSameTime); return }
                          setPreferredTime(val)
                        }}
                        className={inputCls}
                      >
                        <option value="">{lang === 'th' ? 'เลือกเวลา' : 'Select time'}</option>
                        {timeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-2 text-neutral-600 dark:text-neutral-400">
                        {lang === 'th' ? '🕰️ เวลาสำรองที่สะดวก' : '🕰️ Secondary Preferred Starting Time'}
                      </label>
                      <select
                        required value={secondaryTime}
                        onChange={e => {
                          const val = e.target.value
                          if (val && val === preferredTime) { showToast(trans.errSameTime); return }
                          setSecondaryTime(val)
                        }}
                        className={inputCls}
                      >
                        <option value="">{lang === 'th' ? 'เลือกเวลา' : 'Select time'}</option>
                        {timeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <button type="button" onClick={() => setCurrentStep(1)} className="w-1/3 bg-neutral-200 hover:bg-neutral-300 text-neutral-900 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-white font-bold py-4 rounded-xl transition">{trans.btnBack}</button>
                    <button type="submit" disabled={isOnsite && !onsiteReady(onsite)} className="w-2/3 bg-indigo-600 text-white font-bold py-4 rounded-xl hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed">{trans.btnNext}</button>
                  </div>
                </div>
              )}

              {/* ── Step 3: Contact + Payment ── */}
              {currentStep === 3 && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <input type="text" required placeholder={trans.formName} value={name} onChange={e => setName(e.target.value)} className={inputCls} />
                    <input type="email" required placeholder={trans.formEmail} value={email} onChange={e => setEmail(e.target.value)} className={inputCls} />
                  </div>

                  {!isCritique && (
                    <div>
                      <label className="block mb-2 text-neutral-600 dark:text-neutral-400">{trans.formGoal}</label>
                      <textarea
                        rows={3} value={goal} onChange={e => setGoal(e.target.value)}
                        placeholder="e.g., I want to sub-10 or learn full ZBLL"
                        className={`${inputCls} resize-none`}
                      />
                    </div>
                  )}

                  <div className="space-y-6">
                    {/* Promo bookings: remind the use-by date before paying */}
                    {selectedCode && compareAt[selectedCode] !== undefined && (
                      <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200">
                        <span aria-hidden="true">📅</span>
                        <span>
                          {selectedCode === 'pack_4'
                            ? trans.promoUseByPack(dates.useByPack)
                            : trans.promoUseBySingle(dates.useBySingle)}
                        </span>
                      </p>
                    )}

                    {isOnsite && (
                      <p className="flex items-start gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                        <span aria-hidden="true">ℹ️</span>
                        <span>{trans.onsiteCancel}</span>
                      </p>
                    )}

                    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 text-center shadow-sm dark:shadow-none">
                      <h3 className="text-xl font-bold mb-6">{trans.paymentInstruction}</h3>
                      {selectedAmount !== null && (
                        <p className="-mt-3 mb-5 text-3xl font-bold text-indigo-600 dark:text-indigo-400">{fmt(selectedAmount)}</p>
                      )}
                      <img src={qrSrc} alt="Payment QR" className="w-48 h-48 md:w-64 md:h-64 mx-auto bg-white p-2 rounded-xl object-contain" />
                    </div>

                    <div>
                      <label className="block text-sm text-neutral-600 dark:text-neutral-400 mb-2">{trans.receiptLabel}</label>
                      <input
                        type="file" accept="image/*" required
                        onChange={handleReceiptChange}
                        className="w-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 p-3 rounded-xl file:bg-indigo-600 file:border-0 file:rounded-full file:text-white file:px-4 text-neutral-900 dark:text-white"
                      />
                    </div>

                    <div className="flex items-start gap-3 p-4 bg-indigo-600/5 border border-indigo-500/20 rounded-xl">
                      <input
                        type="checkbox" id="confirm-payment"
                        checked={paymentConfirmed} onChange={e => setPaymentConfirmed(e.target.checked)}
                        className="mt-1 w-5 h-5 rounded border-neutral-300 bg-white dark:border-neutral-800 dark:bg-neutral-900 accent-indigo-600"
                      />
                      <label htmlFor="confirm-payment" className="text-sm text-neutral-700 dark:text-neutral-300 cursor-pointer">
                        {trans.confirmCheckbox}
                      </label>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <button
                      type="button"
                      onClick={() => goToStep(isCritique ? 1 : 2)}
                      className="w-1/3 bg-neutral-200 hover:bg-neutral-300 text-neutral-900 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-white font-bold py-4 rounded-xl transition"
                    >
                      {trans.btnBack}
                    </button>
                    <button
                      type="submit"
                      disabled={!paymentConfirmed || submitting}
                      className="w-2/3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-xl transition shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {submitting ? trans.sending : trans.formButton}
                    </button>
                  </div>
                </div>
              )}

            </form>
          )}
        </div>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="py-16 px-6">
        <div className="reveal max-w-3xl mx-auto">
          <Disclosure title={trans.faqTitle}>
            <div className="space-y-6">
              {trans.faqItems.filter(item => !item.onsiteOnly || onsiteAvailable).map((item, i) => (
                <div key={i}>
                  <h3 className="font-bold text-neutral-900 dark:text-white mb-1">{item.q}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {item.a}{promo && item.packExpiry && trans.promoPackFaq(dates.useByPack)}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-8 pt-6 border-t border-neutral-200 dark:border-neutral-800 text-sm text-neutral-600 dark:text-neutral-400">
              {trans.faqMore}{' '}
              <a
                href={FB_MESSENGER_URL}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {trans.faqMoreLink}
              </a>
            </p>
          </Disclosure>
        </div>
      </section>

      {/* ── Toast ── */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md px-5 py-3.5 rounded-xl shadow-2xl text-sm font-medium flex items-start gap-3 border ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-300 text-red-800 dark:bg-red-950 dark:border-red-500/40 dark:text-red-200'
              : 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950 dark:border-emerald-500/40 dark:text-emerald-200'
          }`}
        >
          <span className="flex-1">{toast.msg}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

    </div>
  )
}