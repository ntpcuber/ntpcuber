/**
 * Events offered for live coaching sessions, in the order the booking form
 * shows them. `name` is what the form sends and the bookings API accepts, and
 * what is saved in coaching_bookings.wca_event, so don't rename an existing one.
 *
 * `icon` names the SVG in public/icons/events/ (the WCA event icons from
 * @cubing/icons, MIT licence: see LICENSE.txt there).
 */
export interface CoachingEvent {
  name: string
  icon: string
}

export const COACHING_EVENTS: readonly CoachingEvent[] = [
  { name: '3x3', icon: '333' },
  { name: '2x2', icon: '222' },
  { name: '4x4', icon: '444' },
  { name: '5x5', icon: '555' },
  { name: '6x6', icon: '666' },
  { name: '7x7', icon: '777' },
  { name: 'OH (One-Handed)', icon: '333oh' },
  { name: '3BLD (3x3 Blindfolded)', icon: '333bf' },
  { name: 'Skewb', icon: 'skewb' },
  { name: 'Pyraminx', icon: 'pyram' },
  { name: 'Square-1', icon: 'sq1' },
  { name: 'Megaminx', icon: 'minx' },
  { name: 'FTO (Face Turning Octahedron)', icon: 'fto' },
]

export const COACHING_EVENT_NAMES: readonly string[] = COACHING_EVENTS.map(e => e.name)

export function eventIconUrl(e: CoachingEvent): string {
  return `/icons/events/${e.icon}.svg`
}

export function isCoachingEvent(name: string): boolean {
  return COACHING_EVENT_NAMES.includes(name)
}

// ─── Two events in one Mastery Pack ──────────────────────────────────────────
// Sessions alternate: the first event for sessions 1 and 3, the second for 2
// and 4. Both names are saved together in coaching_bookings.wca_event, e.g.
// "3x3 + OH (One-Handed)", so an event name must never contain the separator.

export const EVENT_SEPARATOR = ' + '

/** The value to save in wca_event for one or two events. */
export function joinEvents(first: string, second?: string | null): string {
  return second ? `${first}${EVENT_SEPARATOR}${second}` : first
}

/** The event of session `number` (1, 2, 3…) of a booking, from its saved wca_event. */
export function eventForSession(wcaEvent: string | null | undefined, number: number): string {
  const events = (wcaEvent ?? '').split(EVENT_SEPARATOR)
  return events[(Math.max(1, number) - 1) % events.length]
}

/** For emails, admin and the dashboard, e.g. "#1 & #3: 3x3 · #2 & #4: OH (One-Handed)". */
export function eventsLabel(wcaEvent: string | null | undefined): string {
  const [first, second] = (wcaEvent ?? '').split(EVENT_SEPARATOR)
  return second ? `#1 & #3: ${first} · #2 & #4: ${second}` : first
}

/** The name without its explanation: "OH (One-Handed)" → "OH". */
export function shortEventName(name: string): string {
  return name.replace(/ \(.*\)$/, '')
}
