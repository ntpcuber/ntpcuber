# Booking Apps Script

`Code.gs` is the Google Apps Script behind the coaching bookings. It lives in
the script editor of the bookings Google Sheet; this folder keeps a copy under
version control. Paste it into the editor whenever it changes here.

It handles four requests from the website (`lib/server/appsScript.ts`):

| Action | Sent when | Does |
|---|---|---|
| `booking` | a student submits the booking form | receipt → Drive, row → sheet, "booking received" emails |
| `confirm` | a live booking is set to Confirmed in admin | Calendar event + Meet link, student invited, "session confirmed" emails |
| `reschedule` | a confirmed session's time changes | moves the event, "time changed" emails |
| `cancel` | a booking is cancelled | deletes the event, "cancelled" emails |
| `review` | a booking is finished in admin: a 1-hour session marked done, or a Mastery Pack's last session (one email per pack) | "how was your session?" email with a one-time review link |

The website only sends `confirm` / `reschedule` / `cancel` / `review` when
`GOOGLE_SCRIPT_SECRET` is set in Vercel.

`review` needs no new Script Property or trigger: the website makes the link
and saves the review, and the script only sends the email. Until the new
`Code.gs` is deployed, the script answers "unknown action: review"; the admin
page shows that, and admin → Reviews → **Email link again** sends it later.

## Script Properties

Project Settings (⚙️) → Script Properties. The repository is public, so these
values never go in `Code.gs`.

| Property | Value |
|---|---|
| `ADMIN_EMAIL` | the address that gets a copy of every email |
| `RECEIPT_FOLDER_ID` | the Google Drive folder id for receipts |
| `SECRET` | a long random password, the same as `GOOGLE_SCRIPT_SECRET` in Vercel |
| `SITE_URL` | optional, defaults to `https://ntpcuber.vercel.app` |

## Switching over without losing any booking emails

1. Copy the old script somewhere safe.
2. Paste `Code.gs`. Add **Services ＋ → Google Calendar API**.
3. Add `ADMIN_EMAIL` and `RECEIPT_FOLDER_ID` (not `SECRET` yet).
4. Run `authorize` once and allow the permissions. Optionally run
   `testMeetLink` and check the log shows a Meet link.
5. Deploy → Manage deployments → ✏️ → Version: **New version** → Deploy.
   (A *new deployment* would change the URL.)
   The live site keeps working: without `SECRET` the script accepts bookings
   as before.
6. In Vercel, add `GOOGLE_SCRIPT_SECRET` (Production and Preview) and redeploy.
7. Add the same value as `SECRET` in Script Properties. From now on the
   script refuses requests without it. No redeploy needed for properties.

## Notifications and Meet links

Every session event gets a real Google Meet conference and your own
notifications 30 and 10 minutes before (`REMINDERS` at the top of `Code.gs`).
Google applies event notifications to the organizer only; students keep
their own calendar's settings.

After updating to a version that adds notifications, run `fixExistingEvents`
once: it adds them to sessions already in your calendar (guests aren't
emailed) and logs any session whose Meet link is only in Location.
