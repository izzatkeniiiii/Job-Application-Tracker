const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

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
