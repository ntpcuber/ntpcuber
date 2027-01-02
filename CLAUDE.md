@AGENTS.md

# NTP Cuber website

Live at https://ntpcuber.vercel.app. Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase, hosted on Vercel.
`README.md` has the basics, but its file list is partly out of date. Trust the code.

## Commands
- `npm run dev`: local site at http://localhost:3000
- `npm test`: unit tests for the pure helpers in `lib/` (`lib/**/*.test.ts`, Node's built-in test runner). There are no tests for pages or API routes.
- `npm run lint`, `npm test` and `npm run build`: run all three before saying a change is done.

## Git
When a change is finished, ask me each time which I want:
1. leave it uncommitted
2. commit locally
3. branch, push and open a pull request

Don't commit or push before I answer. Treat any push to `main` as going live.

## Text and design
- Every visible text needs English and Thai. Use `useLang()` and the page's own `en`/`th` content object.
- Check both light and dark mode (`dark:` classes), and phone width as well as desktop.
- Fonts are Inter and Sarabun, set in `app/layout.tsx`.
- Contact links live in `lib/contact.ts`, the site address in `lib/site.ts`. Don't hardcode them.

## Prices
- `lib/coaching/pricing.ts` is the only place for coaching prices. Change `PERIODS` there. Dates are Bangkok time (`+07:00`).
- The server decides the price, and `/api/bookings` checks the amount. Never trust a price from the browser.
- To preview another date locally: `/coaching?pricingDate=2027-01-05`. This is ignored on the live site.
- Booking names in `SERVICE_NAME_EN` are saved in the database, and the returning-client check matches on "1 Hour". Don't rename them casually.

## Security
- `lib/server/` is server-only. `getAdminClient()` uses the service-role key, which skips all database access rules, so never import it in client code.
- Every `/api/admin/*` route must call `requireAdmin(req)` first.
- Check all input on the server, as `app/api/bookings/route.ts` does.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_SCRIPT_URL`. `.env.example` lists only the first two.

## Database
- Tables: `coaching_bookings`, `coaching_sessions`, `course_purchases`, `course_progress`, `profiles`, `session_reviews`.
- Write each change as a new file in `supabase/migrations/`. I run them myself in the Supabase SQL Editor; don't run them on the live database.
- A migration file existing doesn't mean it has been applied. Read its header and ask me.

## Unfinished work
`app/bootcamp/` and `components/AnnouncementPill.tsx` (commented out in `app/layout.tsx`) are drafts. Don't delete, commit or publish them unless I ask.
