import type { Metadata } from 'next'
import './globals.css'
import { LanguageProvider } from '@/context/LanguageContext'
import { ThemeProvider } from '@/context/ThemeContext'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import FloatingContact from '@/components/FloatingContact'
import Script from 'next/script'
import { SITE_NAME, SITE_URL } from '@/lib/site'
import { FB_PAGE_URL, YOUTUBE_URL, WCA_URL } from '@/lib/contact'
import { Inter, Sarabun } from 'next/font/google'
// import AnnouncementPill from '@/components/AnnouncementPill'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const sarabun = Sarabun({
  subsets: ['thai', 'latin'],
  weight: ['300', '400', '600', '700'],
  variable: '--font-sarabun',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "NTP Cuber | Rubik's Cube Courses & Coaching",
    template: `%s | ${SITE_NAME}`,
  },
  description: "Master speedcubing with structured courses, algorithm resources, and 1-on-1 coaching from Thailand's top competitor.",
  keywords: [
    "Rubik's cube", 'speedcubing', 'speedcubing coaching', "Rubik's cube course", 'Thailand',
    'CLL', 'EG', 'ZBLL', 'Megaminx', 'รูบิค', 'สอนรูบิค', 'คอร์สรูบิค',
  ],
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_US',
    alternateLocale: ['th_TH'],
  },
  twitter: { card: 'summary_large_image' },
  // Google Search Console ownership (HTML tag method)
  verification: { google: '7c1ZyPA_zXY8goB7y1XCi9dsTGNSMB8MtHu98GGZZSc' },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      inLanguage: ['en', 'th'],
    },
    {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: 'Natthaphat Mahtani',
      alternateName: SITE_NAME,
      url: SITE_URL,
      jobTitle: 'Speedcubing Coach',
      sameAs: [YOUTUBE_URL, WCA_URL, FB_PAGE_URL],
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${sarabun.variable}`}>
      <head>
        {/* Inline script — runs before paint, avoids flash */}
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const saved = localStorage.getItem('theme');
                const shouldDark = saved ? saved === 'dark' : true;
                document.documentElement.classList.toggle('dark', shouldDark);
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="font-sans bg-white text-neutral-900 antialiased transition-colors dark:bg-neutral-950 dark:text-neutral-100">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\u003c') }}
        />
        <ThemeProvider>
          <LanguageProvider>
            <Navbar />
            <main>{children}</main>
            <Footer />
            <FloatingContact />
            {/* <AnnouncementPill /> */}
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}