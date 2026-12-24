// lib/server/appsScript.ts
// Talks to the Google Apps Script web app (apps-script/Code.gs): booking
// emails and the sheet, Calendar events with Meet links, and review requests.
import 'server-only'

export type ScriptAction = 'booking' | 'confirm' | 'reschedule' | 'cancel' | 'review'

export interface ScriptReply {
  ok: boolean
  error?: string
  eventId?: string
  meetLink?: string
}

/**
 * Calendar actions need the shared secret on both sides. Until
 * GOOGLE_SCRIPT_SECRET is set in Vercel, the site only sends booking
 * emails, exactly as before.
 */
export function calendarEnabled(): boolean {
  return !!process.env.GOOGLE_SCRIPT_URL && !!process.env.GOOGLE_SCRIPT_SECRET
}

export async function callAppsScript(
  action: ScriptAction, payload: Record<string, unknown>, timeoutMs = 25_000,
): Promise<ScriptReply> {
  const url = process.env.GOOGLE_SCRIPT_URL
  if (!url) return { ok: false, error: 'GOOGLE_SCRIPT_URL is not set' }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, action, secret: process.env.GOOGLE_SCRIPT_SECRET ?? '' }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    // Apps Script answers 200 even when the script failed: read its result field.
    const json = await res.json().catch(() => null) as
      { result?: string; error?: string; eventId?: string; meetLink?: string } | null
    if (!res.ok || !json) return { ok: false, error: `Apps Script returned ${res.status}` }
    if (json.result !== 'success') return { ok: false, error: json.error ?? 'Apps Script reported an error' }
    return { ok: true, eventId: json.eventId, meetLink: json.meetLink }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
