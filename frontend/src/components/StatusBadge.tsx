import type { CSSProperties, ReactNode } from 'react'
import { OUTCOME_INFO, STATUS_INFO, type InterviewOutcome, type Status } from '../types'
import './StatusBadge.css'

function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="status-badge" style={{ '--status-color': color } as CSSProperties}>
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status: Status }) {
  const { label, color } = STATUS_INFO[status]
  return <Badge color={color}>{label}</Badge>
}

export function OutcomeBadge({ outcome }: { outcome: InterviewOutcome }) {
  const { label, color } = OUTCOME_INFO[outcome]
  return (
    <Badge color={color}>
      <span className="visually-hidden">Outcome: </span>
      {label}
    </Badge>
  )
}
