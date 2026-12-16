/** Mirrors the backend schemas in src/job_application_tracker/models.py. */

export type Status = 'wishlist' | 'applied' | 'interviewing' | 'offer' | 'rejected' | 'ghosted'

/** The one status table. Badges, filters, the form select and the summary bar all read it. */
export const STATUS_INFO: Record<Status, { label: string; color: string }> = {
  wishlist: { label: 'Wishlist', color: 'var(--status-wishlist)' },
  applied: { label: 'Applied', color: 'var(--status-applied)' },
  interviewing: { label: 'Interviewing', color: 'var(--status-interviewing)' },
  offer: { label: 'Offer', color: 'var(--status-offer)' },
  rejected: { label: 'Rejected', color: 'var(--status-rejected)' },
  ghosted: { label: 'Ghosted', color: 'var(--status-ghosted)' },
}

/** In table order, which is the order of a job search. */
export const STATUSES = Object.keys(STATUS_INFO) as Status[]

/** Body of a create or update request. */
export interface ApplicationInput {
  company: string
  role: string
  location: string | null
  job_url: string | null
  status: Status
  /** A calendar day, YYYY-MM-DD, with no time zone. */
  applied_date: string | null
  salary_range: string | null
  contact: string | null
  notes: string | null
}

export interface Application extends ApplicationInput {
  id: number
  /** UTC instants, ISO 8601 with an offset. */
  created_at: string
  updated_at: string
}

export interface StatusEvent {
  id: number
  /** Null for the event written when the application was created. */
  from_status: Status | null
  to_status: Status
  changed_at: string
}

export interface ApplicationDetail extends Application {
  /** Oldest first. */
  status_events: StatusEvent[]
  /** Soonest first. */
  interviews: Interview[]
}

export type InterviewKind =
  | 'phone_screen'
  | 'technical'
  | 'behavioral'
  | 'onsite'
  | 'final'
  | 'other'

export const KIND_LABELS: Record<InterviewKind, string> = {
  phone_screen: 'Phone screen',
  technical: 'Technical',
  behavioral: 'Behavioral',
  onsite: 'Onsite',
  final: 'Final',
  other: 'Other',
}

export const KINDS = Object.keys(KIND_LABELS) as InterviewKind[]

export type InterviewOutcome = 'pending' | 'passed' | 'failed'

export const OUTCOME_INFO: Record<InterviewOutcome, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'var(--outcome-pending)' },
  passed: { label: 'Passed', color: 'var(--outcome-passed)' },
  failed: { label: 'Failed', color: 'var(--outcome-failed)' },
}

export const OUTCOMES = Object.keys(OUTCOME_INFO) as InterviewOutcome[]

/** Body of a create or update request. */
export interface InterviewInput {
  /**
   * Wall-clock time as typed, YYYY-MM-DDTHH:MM, with no time zone. The API adds :00 seconds.
   * Read its digits (see dates.ts). `new Date()` would shift a time that the zone skips.
   */
  scheduled_at: string
  kind: InterviewKind
  interviewer: string | null
  notes: string | null
  outcome: InterviewOutcome
}

export interface Interview extends InterviewInput {
  id: number
  application_id: number
  /** UTC instants, ISO 8601 with an offset. */
  created_at: string
  updated_at: string
}

export interface UpcomingInterview extends Interview {
  company: string
  role: string
}

/** The columns of an exported file, which an imported file names in its first row. */
export const CSV_COLUMNS: (keyof ApplicationInput)[] = [
  'company',
  'role',
  'location',
  'job_url',
  'status',
  'applied_date',
  'salary_range',
  'contact',
  'notes',
]

export interface ImportReport {
  added: number
  /** Duplicates of an application already there. */
  skipped: number
  /** `row` is the spreadsheet's row number, so the header is row 1. */
  rejected: { row: number; reason: string }[]
}

export interface Stats {
  total: number
  by_status: Record<Status, number>
}

export type SortKey = 'updated_at' | 'applied_date' | 'company'
export type SortOrder = 'asc' | 'desc'

export interface Filters {
  /** Empty means every status. */
  status: Status[]
  q: string
  sort: SortKey
  order: SortOrder
}
