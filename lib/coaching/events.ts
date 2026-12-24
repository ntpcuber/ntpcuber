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
