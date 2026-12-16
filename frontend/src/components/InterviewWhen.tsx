import { formatWallClock, relativeDay } from '../dates'
import './InterviewWhen.css'

/** The day and time of an interview, as they were typed. */
export function InterviewWhen({ scheduledAt }: { scheduledAt: string }) {
  const { day, time } = formatWallClock(scheduledAt)
  const relative = relativeDay(scheduledAt)
  return (
    <time className="interview-when" dateTime={scheduledAt}>
      <span className="interview-day">{day}</span> <span className="interview-time">{time}</span>
      {relative && (
        <>
          {' '}
          <span className="interview-relative">{relative}</span>
        </>
      )}
    </time>
  )
}
