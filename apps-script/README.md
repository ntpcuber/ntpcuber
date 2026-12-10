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

The website only sends `confirm` / `reschedule` / `cancel` when
`GOOGLE_SCRIPT_SECRET` is set in Vercel.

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
