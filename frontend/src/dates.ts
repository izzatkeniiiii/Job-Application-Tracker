const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function dayMonthYear(day: number, month: number, year: number): string {
  return `${day} ${MONTHS[month - 1]} ${year}`
}

/** Formats a YYYY-MM-DD day from its digits. A Date would shift it in some time zones. */
export function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-').map(Number)
  return dayMonthYear(day, month, year)
}

/** Formats a UTC instant in the browser's local time. */
export function formatInstant(isoInstant: string): string {
  const date = new Date(isoInstant)
  const time = [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
  return `${dayMonthYear(date.getDate(), date.getMonth() + 1, date.getFullYear())}, ${time}`
}

/** The parts of a wall-clock time, YYYY-MM-DDTHH:MM[:SS], read from its digits. */
export function formatWallClock(wallClock: string): { day: string; time: string } {
  const [isoDay, clock] = wallClock.split('T')
  const [year, month, day] = isoDay.split('-').map(Number)
  // UTC on both sides, so only the calendar decides the weekday.
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  return { day: `${weekday} ${dayMonthYear(day, month, year)}`, time: clock.slice(0, 5) }
}

/** A moment on the user's clock, in the wall-clock form, so the two compare as text. */
function toWallClock(date: Date): string {
  const two = (part: number) => String(part).padStart(2, '0')
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  return `${day}T${two(date.getHours())}:${two(date.getMinutes())}`
}

export function isStillAhead(wallClock: string): boolean {
  return wallClock.slice(0, 16) > toWallClock(new Date())
}

export function relativeDay(wallClock: string): 'Today' | 'Tomorrow' | null {
  const now = new Date()
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12)
  const day = wallClock.slice(0, 10)
  if (day === toWallClock(now).slice(0, 10)) return 'Today'
  if (day === toWallClock(tomorrow).slice(0, 10)) return 'Tomorrow'
  return null
}
