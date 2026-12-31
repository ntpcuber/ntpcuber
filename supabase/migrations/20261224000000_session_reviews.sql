-- ============================================================
-- Session reviews: students rate a session, the admin approves
-- the good ones, and the home and coaching pages show the
-- approved ones. NOT applied yet.
--
-- Run in the Supabase SQL Editor. It only adds a new table:
-- existing tables are not changed. Until it has run, the site
-- keeps showing the testimonials written in lib/testimonials.ts,
-- and marking a session done simply sends no review email.
-- Safe to run more than once.
--
-- Only the server (service role) reads and writes this table:
-- students reach it through /api/reviews, the admin page through
-- /api/admin/reviews. So RLS is on and there are no policies on
-- purpose (like coaching_sessions).
--
-- status:
--   requested  email sent, no review yet (token_hash is the link's code)
--   pending    submitted, waiting for the admin
--   approved   shown on the site
--   hidden     not shown
-- ============================================================

begin;

create table if not exists public.session_reviews (
  id              uuid primary key default gen_random_uuid(),
  -- Null for the testimonials imported below. A deleted booking keeps its published review.
  booking_id      uuid references public.coaching_bookings(id) on delete set null,
  session_number  smallint check (session_number between 1 and 4),
  -- SHA-256 of the one-time code in the email link; the code itself is never stored.
  token_hash      text unique,
  status          text not null default 'requested'
                  constraint session_reviews_status_check
                  check (status = any (array['requested', 'pending', 'approved', 'hidden'])),
  rating          smallint check (rating between 1 and 5),
  comment         text check (char_length(comment) <= 2000),
  -- Optional Thai version of an English review (the imported ones have one).
  comment_th      text check (char_length(comment_th) <= 2000),
  show_name       boolean not null default false,
  display_name    text,          -- e.g. "Pornpat W.", shown only when show_name
  service         text,          -- the service name shown under the review
  requested_at    timestamptz,
  submitted_at    timestamptz,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- One review per session.
  constraint session_reviews_one_per_session unique (booking_id, session_number),
  -- Anything past "requested" has a rating and a comment.
  constraint session_reviews_submitted_check
    check (status = 'requested' or (rating is not null and comment is not null))
);

create index if not exists session_reviews_status_idx
  on public.session_reviews (status, approved_at desc);

drop trigger if exists set_updated_at on public.session_reviews;
create trigger set_updated_at
  before update on public.session_reviews
  for each row execute function public.update_updated_at();

alter table public.session_reviews enable row level security;

-- In this project service_role gets no table privileges by default
-- (see 20261209000100_coaching_sessions_grants.sql).
grant select, insert, update, delete on public.session_reviews to service_role;

-- The testimonials that were written into the site's code, so the pages look
-- the same on day one. Newest approved shows first, so these keep their order
-- and new approved reviews appear before them. Only added once.
insert into public.session_reviews
  (display_name, service, rating, comment, comment_th, approved_at, status, show_name, submitted_at)
select v.display_name, v.service, v.rating, v.comment, v.comment_th, v.approved_at, 'approved', true, v.approved_at
from (values
  ($t$Pornpat W.$t$, $t$Mastery Pack Live 1-on-1 (4 Sessions)$t$, 5, $t$I purchased the Mastery Pack, and it was worth every penny. I’ve been stuck averaging 8 to 9 seconds on 3x3 for over two years with no idea how or what to improve. Having a coach helped me identify all of my weaknesses, and I really appreciated the custom training plan provided with each session. I would definitely buy this again!$t$, $t$ผมซื้อ แพ็กเกจเชี่ยวชาญมาแล้วและบอกได้เลยว่าคุ้มค่ามากเลยครับ ผมติดอยู่ที่เวลาเฉลี่ย 8–9 วินาทีบน 3x3 มาสองปีแล้ว แต่ไม่รู้ว่าควรปรับปรุงตรงไหนและแก้ไขอย่างไร การมีโค้ชช่วยให้ผมระบุจุดอ่อนทุกอย่างได้ชัดเจน และผมชอบมากที่ได้รับแผนฝึกซ้อมที่ปรับให้เหมาะกับตนเองในแต่ละครั้งที่เจอกัน ผมจะซื้ออีกแน่นอนครับ$t$, timestamptz '2026-12-01 00:00:00+07' - interval '0 minutes'),
  ($t$Achira S.$t$, $t$Mastery Pack (4 Sessions) & Live 1-on-1 Session (1 Hour)$t$, 5, $t$Before training, my average solve time was around 20 seconds. After learning with Coach Jashan, I improved to 15–17 seconds! The coaching is easy to understand and helped me improve my F2L, look-ahead, and problem-solving approach in a much more structured way. Thank you for helping me level up my solving skills.$t$, $t$ก่อนเรียนผมทำเวลาได้ประมาณ 20 วินาที แต่หลังจากเรียนกับพี่จาชั่น ตอนนี้ลดลงเหลือ 15–17 วินาทีแล้วครับ! การสอนเข้าใจง่าย และช่วยให้ผมพัฒนาทักษะ F2L, look-ahead และการคิดแก้แบบมีหลักการมากขึ้นครับ ขอบคุณพี่จาชั่นที่ช่วยอัปสกิลให้ผมครับ$t$, timestamptz '2026-12-01 00:00:00+07' - interval '1 minutes'),
  ($t$Wasikrit R.$t$, $t$Mastery Pack Live 1-on-1 (4 Sessions)$t$, 5, $t$From what I’ve learned from Sarah’s Advanced algorithms, it has been both fun and very useful. The teaching is easy to understand and very detailed, which has helped me memorize and perform the algorithms much better.$t$, $t$จากที่ผมได้เรียนรู้อัลกอริทึมของ Sarah’s Advanced รู้สึกว่าสนุกและมีประโยชน์มาก สอนเข้าใจง่ายและละเอียด ทำให้ผมสามารถจำและทำอัลกอริทึมได้ดีขึ้นครับ$t$, timestamptz '2026-12-01 00:00:00+07' - interval '2 minutes'),
  ($t$Krittamuk R.$t$, $t$Live 1-on-1 Session (1 Hour)$t$, 5, $t$After finishing class, I feel like I gained so many insights to help me keep improving. The teaching style was super easy to follow and every little detail was explained so clearly. Once I save up enough money I’ll buy this class again$t$, $t$หลังจากเรียนจบคลาสวันนี้ ผมรู้สึกว่าได้ความเข้าใจใหม่มากมายที่ช่วยให้ผมพัฒนาตัวเองต่อไปได้อย่างต่อเนื่อง สไตล์การสอนเข้าใจง่ายมาก และอธิบายรายละเอียดเล็ก ๆ ทุกอย่างชัดเจนมาก ผมจะเก็บเงินให้พอแล้วค่อยซื้อคลาสนี้อีกแน่นอน$t$, timestamptz '2026-12-01 00:00:00+07' - interval '3 minutes'),
  ($t$Chawanwit C.$t$, $t$Video Critique (Video Analysis)$t$, 5, $t$Provides clear, detailed explanations that are easy to understand, and pinpoints strengths and weaknesses so thoroughly I discovered things about my own performance I hadn't noticed.$t$, $t$อธิบายละเอียดและเข้าใจง่ายมากครับ บอกจุดอ่อนและจุดแข็งอย่างชัดเจนละเอียดถึงขั้นที่ตัวเองยังไม่รู้เลยครับ$t$, timestamptz '2026-12-01 00:00:00+07' - interval '4 minutes'),
  ($t$Naboon S.$t$, $t$Live 1-on-1 Session (1 Hour)$t$, 5, $t$Coach Jashan explains things in a way that’s easy to understand and is really friendly and approachable. It helped me so much!$t$, $t$พี่จาชั่นสอนเข้าใจง่ายและเป็นกันเองมากครับ ช่วยผมได้เยอะเลย$t$, timestamptz '2026-12-01 00:00:00+07' - interval '5 minutes')

) as v(display_name, service, rating, comment, comment_th, approved_at)
where not exists (select 1 from public.session_reviews where booking_id is null and session_number is null);

commit;
