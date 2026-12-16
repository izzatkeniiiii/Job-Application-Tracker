import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { formatDay, formatInstant } from '../dates'
import { detailLink } from '../navigation'
import type { Application, Filters, SortKey, SortOrder } from '../types'
import { StatusBadge } from './StatusBadge'
import './ApplicationTable.css'

/** The columns in display order. A sort entry makes the header a sort button. */
const COLUMNS: { label: string; sort?: { key: SortKey; firstOrder: SortOrder } }[] = [
  { label: 'Company', sort: { key: 'company', firstOrder: 'asc' } },
  { label: 'Role' },
  { label: 'Status' },
  { label: 'Applied', sort: { key: 'applied_date', firstOrder: 'desc' } },
  { label: 'Last updated', sort: { key: 'updated_at', firstOrder: 'desc' } },
]

interface Props {
  applications: Application[]
  sort: Filters['sort']
  order: Filters['order']
  onSort: (sort: SortKey, order: SortOrder) => void
  onDelete: (application: Application) => void
}

export function ApplicationTable({ applications, sort, order, onSort, onDelete }: Props) {
  const navigate = useNavigate()
  const { search } = useLocation()

  /** A click anywhere else in a row opens it. The company link covers keyboard and new tab. */
  function openRow(event: MouseEvent, id: number) {
    // Links and buttons in the row do their own thing.
    if ((event.target as Element).closest('a, button')) return
    // A drag that selected text ends in a click.
    if (window.getSelection()?.toString()) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const { to, state } = detailLink(id, search)
    navigate(to, { state })
  }

  return (
    <table className="application-table">
      <thead>
        <tr>
          {COLUMNS.map((column) => {
            if (!column.sort) {
              return (
                <th key={column.label} scope="col">
                  {column.label}
                </th>
              )
            }
            const { key, firstOrder } = column.sort
            const active = key === sort
            const flipped = order === 'asc' ? 'desc' : 'asc'
            return (
              <th
                key={column.label}
                scope="col"
                aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
              >
                <button
                  type="button"
                  className="sort-button"
                  onClick={() => onSort(key, active ? flipped : firstOrder)}
                >
                  {column.label}
                  <span className="sort-arrow" aria-hidden="true">
                    {active ? (order === 'asc' ? '▲' : '▼') : '↕'}
                  </span>
                </button>
              </th>
            )
          })}
          <th scope="col">
            <span className="visually-hidden">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {applications.map((application) => (
          <tr key={application.id} onClick={(event) => openRow(event, application.id)}>
            <td>
              <Link className="company-link" {...detailLink(application.id, search)}>
                {application.company}
              </Link>
            </td>
            <td>
              {application.role}
              {application.job_url && (
                <a className="job-link" href={application.job_url} target="_blank" rel="noreferrer">
                  Job posting <span aria-hidden="true">↗</span>{' '}
                  <span className="visually-hidden">
                    at {application.company} (opens in a new tab)
                  </span>
                </a>
              )}
            </td>
            <td>
              <StatusBadge status={application.status} />
            </td>
            <td className="date-cell">
              {application.applied_date ? (
                <time dateTime={application.applied_date}>
                  {formatDay(application.applied_date)}
                </time>
              ) : (
                <span className="muted">Not yet</span>
              )}
            </td>
            <td className="date-cell">
              <time dateTime={application.updated_at}>{formatInstant(application.updated_at)}</time>
            </td>
            <td className="actions-cell">
              <button
                type="button"
                className="button button-small button-danger-quiet"
                onClick={() => onDelete(application)}
              >
                Delete{' '}
                <span className="visually-hidden">
                  {application.role} at {application.company}
                </span>
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
