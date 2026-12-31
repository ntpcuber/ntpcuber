/**
 * NTP Cuber — coaching bookings (Google Apps Script, bound to the bookings sheet)
 *
 * The website (lib/server/appsScript.ts) POSTs JSON here. `action` says what to do:
 *   booking     new booking: receipt → Drive, row → sheet, "booking received" emails
 *   confirm     create the Calendar event + Meet link, invite the student, "confirmed" emails
 *   reschedule  move the event, "time changed" emails
 *   cancel      delete the event, "cancelled" emails
 *   review      "how was your session?" email with the review link
 * Requests without an action are treated as `booking` (the old website format).
 *
 * Settings live in Project Settings → Script Properties, never in this file
 * (the website's code, including this copy, is public):
 *   ADMIN_EMAIL        where your copies of the emails go
 *   RECEIPT_FOLDER_ID  Google Drive folder for payment receipts
 *   SECRET             the same value as GOOGLE_SCRIPT_SECRET in Vercel
 *   SITE_URL           optional, defaults to https://ntpcuber.vercel.app
 *
 * Needs the "Google Calendar API" advanced service (Services ＋).
 * Deploy as a web app: Execute as Me, Who has access Anyone. After editing,
 * use Manage deployments → edit → New version, so the URL stays the same.
 */

const TZ = 'Asia/Bangkok';
const CALENDAR_ID = 'primary';

// Your own Calendar notifications for every session (Google applies event
// reminders to the organizer only; students keep their own calendar settings).
const REMINDERS = {
  useDefault: false,
  overrides: [{ method: 'popup', minutes: 30 }, { method: 'popup', minutes: 10 }],
};

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty('SECRET');
    const action = data.action || 'booking';

    // Once SECRET is set, every request must carry it. Before that, only
    // bookings are accepted, so the site keeps working while you switch over.
    if (secret) {
      if (data.secret !== secret) {
        console.warn('Refused: the password from the website does not match SECRET (website sent ' +
          (data.secret ? data.secret.length + ' characters' : 'no password') + ', SECRET has ' + secret.length + ')');
        return reply({ result: 'error', error: 'unauthorized' });
      }
    } else if (action !== 'booking') {
      console.warn('Refused ' + action + ': SECRET is not set in Script Properties');
      return reply({ result: 'error', error: 'SECRET is not set in Script Properties' });
    }

    const config = {
      adminEmail: props.getProperty('ADMIN_EMAIL'),
      folderId: props.getProperty('RECEIPT_FOLDER_ID'),
      siteUrl: (props.getProperty('SITE_URL') || 'https://ntpcuber.vercel.app').replace(/\/$/, ''),
    };
    if (!config.adminEmail) {
      console.warn('Stopped: ADMIN_EMAIL is not set in Script Properties');
      return reply({ result: 'error', error: 'ADMIN_EMAIL is not set in Script Properties' });
    }
    console.log('Action: ' + action + (data.bookingId ? ', booking ' + data.bookingId : ''));

    switch (action) {
      case 'booking':    return reply(handleBooking(data, config));
      case 'confirm':    return reply(handleConfirm(data, config));
      case 'reschedule': return reply(handleReschedule(data, config));
      case 'cancel':     return reply(handleCancel(data, config));
      case 'review':     return reply(handleReview(data, config));
      default:
        console.warn('Unknown action: ' + action);
        return reply({ result: 'error', error: 'unknown action: ' + action });
    }
  } catch (err) {
    console.error('Error: ' + err);
    return reply({ result: 'error', error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ─── New booking ──────────────────────────────────────────────────────────────

function handleBooking(data, config) {
  const formattedDate = Array.isArray(data.availableDate)
    ? data.availableDate.join(', ')
    : (data.availableDate || 'N/A');
  const isCritique = String(data.service || '').indexOf('Critique') !== -1;

  // 1. Receipt → Google Drive
  let receiptUrl = '';
  if (data.receiptData && config.folderId) {
    const folder = DriveApp.getFolderById(config.folderId);
    const timestamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
    const extension = data.receiptName ? String(data.receiptName).split('.').pop().toLowerCase() : 'png';
    const fileName = 'receipt_' + safeFileName(data.name || 'unknown') + '_' +
      safeFileName(data.service || 'service') + '_' + timestamp + '.' + extension;
    const blob = Utilities.newBlob(
      Utilities.base64Decode(data.receiptData),
      extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/png',
      fileName
    );
    receiptUrl = folder.createFile(blob).getUrl();
  }

  // 2. Row → sheet (same columns as before, plus the booking id at the end)
  SpreadsheetApp.getActiveSpreadsheet().getActiveSheet().appendRow([
    new Date(), data.name, data.email, data.service, data.videoLink, data.wcaEvent,
    formattedDate, data.preferredTime, data.secondaryTime, data.goal, receiptUrl, data.bookingId || '',
  ]);

  // 3. Email to you
  const when = data.sessionWhenEn || '';
  const rows = [
    ['Name', data.name], ['Email', data.email], ['Service', data.service],
    ['Amount', data.amount ? '฿' + data.amount : ''],
    isCritique ? ['Video Link', data.videoLink || 'N/A'] : ['WCA Event', data.wcaEvent || 'N/A'],
  ];
  if (!isCritique) {
    if (when) rows.push(['Session', when]);
    else rows.push(['Available Day', formattedDate], ['Preferred Time', data.preferredTime], ['Secondary Time', data.secondaryTime]);
    rows.push(['Goal', data.goal || 'N/A']);
  }
  if (receiptUrl) rows.push(['Receipt', receiptUrl]);
  sendMail(config.adminEmail, '🧩 New Coaching Booking: ' + plain(data.name),
    '<p>You have a new booking! Check the receipt, then set it to <b>Confirmed</b> in the admin page' +
    (isCritique ? '.' : ' to send the Google Meet link.') + '</p>' +
    detailsList(rows) +
    button(config.siteUrl + '/admin', 'Open admin page'));

  // 4. Email to the student
  let en, th;
  if (isCritique) {
    en = '<p>Thank you for purchasing a <strong>' + esc(data.service) + '</strong> service!<br>' +
         "I'll analyze your videos and get back to you shortly.</p>";
    th = '<p>ขอบคุณที่สั่งซื้อบริการ <strong>' + esc(data.service) + '</strong>!<br>' +
         'วิดีโอของคุณจะได้รับการวิเคราะห์และติดต่อกลับโดยเร็วที่สุด</p>';
  } else if (when) {
    en = '<p>Thank you for booking a <strong>' + esc(data.service) + '</strong>!</p>' +
         detailsList([['WCA Event to coach', data.wcaEvent || 'N/A'], ['Session', when]]) +
         "<p>Your time is reserved. Once I've confirmed your payment, you'll get a second email with the Google Meet link.</p>";
    th = '<p>ขอบคุณที่จอง <strong>' + esc(data.service) + '</strong>!</p>' +
         detailsList([['ประเภทที่ต้องการให้โค้ช', data.wcaEvent || '-'], ['เวลาเรียน', data.sessionWhenTh || when]]) +
         '<p>เราได้จองเวลานี้ไว้ให้คุณแล้ว เมื่อยืนยันการชำระเงินเรียบร้อย คุณจะได้รับอีเมลฉบับที่สองพร้อมลิงก์ Google Meet</p>';
  } else {
    // Old booking format (preferred times instead of a booked slot)
    en = '<p>Thank you for purchasing a <strong>' + esc(data.service) + '</strong> session!</p>' +
         detailsList([['WCA Event to coach', data.wcaEvent || 'N/A'], ['Available Day', formattedDate],
                      ['Preferred Time', data.preferredTime], ['Secondary Time', data.secondaryTime]]) +
         '<p>I have received your request and will contact you with a confirmed time shortly.</p>';
    th = '<p>ขอบคุณที่สั่งซื้อ <strong>' + esc(data.service) + '</strong>!</p>' +
         detailsList([['ประเภทที่ต้องการให้โค้ช', data.wcaEvent || '-'], ['วันที่สะดวก', formattedDate],
                      ['เวลาหลักที่ต้องการ', data.preferredTime], ['เวลาสำรองที่ต้องการ', data.secondaryTime]]) +
         '<p>ทางเราได้รับคำขอของคุณเรียบร้อยแล้ว จะยืนยันเวลาและติดต่อกลับโดยเร็วที่สุด</p>';
  }
  sendMail(data.email, '📩 Booking Received - NTP Cuber 🧊', bilingual(data.name, en, th));

  return { result: 'success' };
}

// ─── Confirm: Calendar event + Meet link ──────────────────────────────────────

function handleConfirm(data, config) {
  const eventId = eventIdFor(data.sessionId);
  const resource = {
    id: eventId,
    summary: eventTitle(data),
    description: eventDescription(data),
    start: { dateTime: data.start, timeZone: TZ },
    end: { dateTime: data.end, timeZone: TZ },
    attendees: [{ email: data.email, displayName: data.name }],
    guestsCanInviteOthers: false,
    guestsCanModify: false,
    reminders: REMINDERS,
  };

  // A real Google Meet conference (the "Join with Google Meet" button): the
  // Mastery Pack's earlier session's, else a new one. A link saved on the
  // booking earlier (pasted by hand, or left from a cancelled event) is
  // replaced: the site saves the new link and the email below sends it.
  if (data.reuseEventId) {
    const first = Calendar.Events.get(CALENDAR_ID, data.reuseEventId);
    if (first.conferenceData) {
      resource.conferenceData = {
        conferenceId: first.conferenceData.conferenceId,
        conferenceSolution: first.conferenceData.conferenceSolution,
        entryPoints: first.conferenceData.entryPoints,
      };
    }
  }
  if (!resource.conferenceData) {
    resource.conferenceData = {
      createRequest: { requestId: String(data.sessionId), conferenceSolutionKey: { type: 'hangoutsMeet' } },
    };
  }

  // The event id comes from the session id, so a retry never makes a second event.
  let event;
  let isNew = true;
  try {
    event = Calendar.Events.insert(resource, CALENDAR_ID, { conferenceDataVersion: 1, sendUpdates: 'all' });
  } catch (err) {
    if (String(err).indexOf('already exists') === -1) throw err;
    event = Calendar.Events.get(CALENDAR_ID, eventId);
    if (event.status === 'cancelled') {
      resource.status = 'confirmed';
      event = Calendar.Events.update(resource, CALENDAR_ID, eventId, { conferenceDataVersion: 1, sendUpdates: 'all' });
    } else {
      isNew = false;   // made by an earlier try: don't email again
    }
  }

  const meetLink = waitForMeetLink(event);

  if (isNew) {
    const sessionLine = data.sessionsTotal > 1 ? ' (' + data.sessionNumber + '/' + data.sessionsTotal + ')' : '';
    // Payment is confirmed once, with the first session. A later session of a
    // Mastery Pack (or one added after a time change) is just "booked".
    const later = data.sessionsTotal > 1 && Number(data.sessionNumber) > 1;
    const en = (later
        ? '<p>Your next <strong>' + esc(data.service) + '</strong> session' + sessionLine + ' is booked!</p>'
        : '<p>Your payment is confirmed and your <strong>' + esc(data.service) + sessionLine + '</strong> is booked!</p>') +
      detailsList([['WCA Event', data.wcaEvent || 'N/A'], ['Session', data.whenEn]]) +
      (meetLink ? button(meetLink, 'Join Google Meet') + '<p style="font-size:13px;color:#555">' + esc(meetLink) + '</p>' : '') +
      '<p>Please join on time with your camera on. Need to reschedule? Message me at least 24 hours before the session.</p>' +
      '<p>You can also find this link on your <a href="' + esc(config.siteUrl) + '/dashboard">dashboard</a>.</p>';
    const th = (later
        ? '<p>คลาสถัดไปของ <strong>' + esc(data.service) + '</strong>' + sessionLine + ' จองเรียบร้อยแล้ว!</p>'
        : '<p>ยืนยันการชำระเงินแล้ว <strong>' + esc(data.service) + sessionLine + '</strong> ของคุณจองเรียบร้อย!</p>') +
      detailsList([['ประเภทที่โค้ช', data.wcaEvent || '-'], ['เวลาเรียน', data.whenTh]]) +
      (meetLink ? button(meetLink, 'เข้าห้อง Google Meet') : '') +
      '<p>กรุณาเข้าเรียนตรงเวลาและเปิดกล้องระหว่างเรียน หากต้องการเลื่อนเวลา กรุณาแจ้งล่วงหน้าอย่างน้อย 24 ชั่วโมง</p>' +
      '<p>ดูลิงก์นี้ได้ที่<a href="' + esc(config.siteUrl) + '/dashboard">แดชบอร์ด</a>ของคุณ</p>';
    const subject = later
      ? '📅 Session' + sessionLine + ' Booked - NTP Cuber 🧊'
      : '✅ Session Confirmed - NTP Cuber 🧊';
    sendMail(data.email, subject, bilingual(data.name, en, th));
    sendMail(config.adminEmail, '✅ Confirmed: ' + plain(data.name) + ' · ' + plain(data.whenEn),
      '<p>Calendar event created and the student was emailed.</p>' +
      detailsList([['Student', data.name + ' <' + data.email + '>'], ['Service', data.service + sessionLine],
                   ['Session', data.whenEn], ['Meet', meetLink || '(none)']]));
  }

  return { result: 'success', eventId: event.id, meetLink: meetLink };
}

// ─── Reschedule ───────────────────────────────────────────────────────────────

function handleReschedule(data, config) {
  const event = Calendar.Events.patch(
    { start: { dateTime: data.start, timeZone: TZ }, end: { dateTime: data.end, timeZone: TZ }, reminders: REMINDERS },
    CALENDAR_ID, data.eventId, { sendUpdates: 'all' }
  );
  const meetLink = event.hangoutLink || (isMeetLink(data.meetLink) ? data.meetLink : '');

  const en = '<p>The time of your <strong>' + esc(data.service) + '</strong> has changed. The new time is:</p>' +
    detailsList([['Session', data.whenEn]]) +
    (meetLink ? button(meetLink, 'Join Google Meet') + '<p style="font-size:13px;color:#555">The Meet link stays the same.</p>' : '');
  const th = '<p>เวลาเรียน <strong>' + esc(data.service) + '</strong> ของคุณมีการเปลี่ยนแปลง เวลาใหม่คือ:</p>' +
    detailsList([['เวลาเรียน', data.whenTh]]) +
    (meetLink ? button(meetLink, 'เข้าห้อง Google Meet') + '<p style="font-size:13px;color:#555">ลิงก์ Google Meet ยังเป็นลิงก์เดิม</p>' : '');
  sendMail(data.email, '🔁 Session Time Changed - NTP Cuber 🧊', bilingual(data.name, en, th));
  sendMail(config.adminEmail, '🔁 Moved: ' + plain(data.name) + ' · ' + plain(data.whenEn),
    detailsList([['Student', data.name + ' <' + data.email + '>'], ['Service', data.service], ['New time', data.whenEn]]));

  return { result: 'success', eventId: event.id, meetLink: meetLink };
}

// ─── Cancel ───────────────────────────────────────────────────────────────────

function handleCancel(data, config) {
  try {
    Calendar.Events.remove(CALENDAR_ID, data.eventId, { sendUpdates: 'all' });
  } catch (err) {
    // Already deleted (for example by hand in Google Calendar): nothing left to do.
    if (!/not found|deleted|410|404/i.test(String(err))) throw err;
  }

  const en = '<p>Your <strong>' + esc(data.service) + '</strong> on <strong>' + esc(data.whenEn) + '</strong> has been cancelled.</p>' +
    "<p>If you didn't expect this, please message me on Facebook.</p>";
  const th = '<p><strong>' + esc(data.service) + '</strong> เวลา <strong>' + esc(data.whenTh) + '</strong> ถูกยกเลิกแล้ว</p>' +
    '<p>หากไม่ได้คาดว่าจะถูกยกเลิก กรุณาทักมาทางเพจ Facebook</p>';
  sendMail(data.email, '❌ Session Cancelled - NTP Cuber 🧊', bilingual(data.name, en, th));
  sendMail(config.adminEmail, '❌ Cancelled: ' + plain(data.name) + ' · ' + plain(data.whenEn),
    detailsList([['Student', data.name + ' <' + data.email + '>'], ['Service', data.service], ['Session', data.whenEn]]));

  return { result: 'success' };
}

// ─── Review request ───────────────────────────────────────────────────────────

/**
 * Sent when a booking is finished in admin: a 1-hour session when it's marked
 * done, a Mastery Pack once, after its last session (sessionNumber is then the
 * pack's last session). The website makes the link (with a one-time code) and
 * saves the review; this only sends the email. No copy to you: new reviews
 * wait in admin → Reviews.
 */
function handleReview(data, config) {
  const url = String(data.reviewUrl || '');
  if (!/^https:\/\/[^\s"'<>]+\/review\?t=[A-Za-z0-9_%-]+$/.test(url)) {
    return { result: 'error', error: 'invalid review link' };
  }
  const total = Number(data.sessionsTotal) || 1;
  const pack = total > 1;

  const en = '<p>Thank you for ' + (pack ? 'completing your' : 'your') + ' <strong>' + esc(data.service) + '</strong>!</p>' +
    '<p>How was it? A star rating and a few lines would mean a lot. They help me coach better, ' +
    'and help other cubers decide. It takes about a minute, and you can choose whether your name is shown.</p>' +
    button(url, '⭐ Leave a review') +
    '<p style="font-size:13px;color:#555">' + esc(url) + '<br>This link is just for you and works once. ' +
    'You can also leave a review from your <a href="' + esc(config.siteUrl) + '/dashboard">dashboard</a>.</p>';
  const th = '<p>ขอบคุณที่เรียน <strong>' + esc(data.service) + '</strong>' + (pack ? ' จนครบทุกครั้ง' : '') + '!</p>' +
    '<p>คลาสเป็นอย่างไรบ้าง? ให้คะแนนและเขียนสั้น ๆ สักสองสามบรรทัดจะช่วยได้มาก ' +
    'ช่วยให้การสอนดีขึ้น และช่วยให้นักคิวบ์คนอื่นตัดสินใจได้ ใช้เวลาประมาณหนึ่งนาที และเลือกได้ว่าจะแสดงชื่อหรือไม่</p>' +
    button(url, '⭐ เขียนรีวิว') +
    '<p style="font-size:13px;color:#555">ลิงก์นี้สำหรับคุณเท่านั้นและใช้ได้ครั้งเดียว ' +
    'เขียนรีวิวจาก<a href="' + esc(config.siteUrl) + '/dashboard">แดชบอร์ด</a>ได้เช่นกัน</p>';
  const subject = pack ? '⭐ How was your Mastery Pack? - NTP Cuber 🧊' : '⭐ How was your session? - NTP Cuber 🧊';
  sendMail(data.email, subject, bilingual(data.name, en, th));

  return { result: 'success' };
}

// ─── Calendar helpers ─────────────────────────────────────────────────────────

/** Calendar ids may use a–v and 0–9: a session UUID without dashes fits. */
function eventIdFor(sessionId) {
  return 'ntp' + String(sessionId).toLowerCase().replace(/[^a-v0-9]/g, '');
}

function eventTitle(data) {
  const n = data.sessionsTotal > 1 ? ' (' + data.sessionNumber + '/' + data.sessionsTotal + ')' : '';
  return data.service + ' · ' + data.name + n;
}

function eventDescription(data) {
  return [
    'NTP Cuber coaching',
    'WCA event: ' + (data.wcaEvent || '-'),
    'Goal: ' + (data.goal || '-'),
    'Booking: ' + data.bookingId,
  ].join('\n');
}

/** A new Meet link can take a moment to be ready. */
function waitForMeetLink(event) {
  for (let i = 0; i < 5; i++) {
    if (event.hangoutLink) return event.hangoutLink;
    const status = event.conferenceData && event.conferenceData.createRequest &&
      event.conferenceData.createRequest.status && event.conferenceData.createRequest.status.statusCode;
    if (status !== 'pending') break;
    Utilities.sleep(1000);
    event = Calendar.Events.get(CALENDAR_ID, event.id);
  }
  return event.hangoutLink || '';
}

function isMeetLink(v) {
  return typeof v === 'string' && /^https:\/\/meet\.google\.com\/[A-Za-z0-9\/?=&._-]+$/.test(v);
}

// ─── Email helpers ────────────────────────────────────────────────────────────

function sendMail(to, subject, innerHtml) {
  const html = '<!DOCTYPE html><html><body style="font-family: Arial, Helvetica, sans-serif; color: #111; line-height: 1.6;">' +
    innerHtml + '</body></html>';
  const text = innerHtml.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h3)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  MailApp.sendEmail(to, subject, text, { htmlBody: html, name: 'NTP Cuber' });
}

/** English first, then Thai, like the original emails. */
function bilingual(name, en, th) {
  return '<p>Hi ' + esc(name) + ',</p>' + en +
    '<p>Best regards,<br><strong>NTP Cuber</strong></p>' +
    '<hr style="margin: 30px 0;">' +
    '<p>สวัสดีคุณ ' + esc(name) + ',</p>' + th +
    '<p>ขอแสดงความนับถือ<br><strong>NTP Cuber</strong></p>';
}

function detailsList(rows) {
  return '<ul style="padding-left: 20px;">' + rows.map(function (r) {
    return '<li><strong>' + esc(r[0]) + ':</strong> ' + esc(r[1] == null || r[1] === '' ? 'N/A' : r[1]) + '</li>';
  }).join('') + '</ul>';
}

function button(href, label) {
  return '<p><a href="' + esc(href) + '" style="display:inline-block;background:#4f46e5;color:#fff;' +
    'padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:bold">' + esc(label) + '</a></p>';
}

/** Students type names, goals and links: never put them in an email as raw HTML. */
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** For subject lines: plain text on one line. */
function plain(v) {
  return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').slice(0, 120);
}

function safeFileName(text) {
  return String(text).trim().replace(/[\/\\?%*:|"<>]/g, '').replace(/\s+/g, '_');
}

// ─── Run these from the editor to test ────────────────────────────────────────

/** Run once after pasting: asks for the Drive, Sheets, Gmail and Calendar permissions. */
function authorize() {
  DriveApp.getRootFolder();
  SpreadsheetApp.getActiveSpreadsheet();
  MailApp.getRemainingDailyQuota();
  Calendar.CalendarList.get(CALENDAR_ID);
  console.log('Authorized. Emails left today: ' + MailApp.getRemainingDailyQuota());
}

/**
 * Run once after updating: adds your 30- and 10-minute notifications to the
 * sessions already in your calendar (next 90 days). Guests are not emailed.
 * Also lists sessions whose Meet link is only in Location, so you can decide
 * what to do with them; it doesn't change their link, because the student
 * already has that one by email.
 */
function fixExistingEvents() {
  const now = new Date();
  const until = new Date(now.getTime() + 90 * 24 * 3600 * 1000);
  let pageToken;
  let updated = 0;
  const locationOnly = [];
  do {
    const page = Calendar.Events.list(CALENDAR_ID, {
      timeMin: now.toISOString(), timeMax: until.toISOString(),
      singleEvents: true, maxResults: 250, pageToken: pageToken,
    });
    (page.items || []).forEach(function (ev) {
      if (String(ev.id).indexOf('ntp') !== 0 || ev.status === 'cancelled') return;
      Calendar.Events.patch({ reminders: REMINDERS }, CALENDAR_ID, ev.id, { sendUpdates: 'none' });
      updated++;
      if (!ev.conferenceData) {
        locationOnly.push((ev.start && ev.start.dateTime) + '  ' + ev.summary + '  ' + (ev.location || '(no link)'));
      }
    });
    pageToken = page.nextPageToken;
  } while (pageToken);

  console.log('Notifications added to ' + updated + ' session(s).');
  if (locationOnly.length) {
    console.log('Meet link only in Location (' + locationOnly.length + '):\n' + locationOnly.join('\n'));
  } else {
    console.log('Every session has a real Google Meet.');
  }
}

/** Creates a test event with a Meet link tomorrow, logs the link, then deletes it. No emails. */
function testMeetLink() {
  const start = new Date(Date.now() + 24 * 3600 * 1000);
  const end = new Date(start.getTime() + 3600 * 1000);
  const event = Calendar.Events.insert({
    summary: 'NTP Cuber test (deleted automatically)',
    start: { dateTime: start.toISOString(), timeZone: TZ },
    end: { dateTime: end.toISOString(), timeZone: TZ },
    conferenceData: { createRequest: { requestId: 'test-' + start.getTime(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  }, CALENDAR_ID, { conferenceDataVersion: 1 });
  console.log('Meet link: ' + waitForMeetLink(event));
  Calendar.Events.remove(CALENDAR_ID, event.id);
}
