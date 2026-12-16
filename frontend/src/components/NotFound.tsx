import type { ReactNode } from 'react'
import { Link, type To } from 'react-router'

interface Props {
  title: string
  children: ReactNode
  backTo: To
}

export function NotFound({ title, children, backTo }: Props) {
  return (
    <div className="placeholder">
      <h2>{title}</h2>
      <p>{children}</p>
      <Link className="button" to={backTo}>
        Back to applications
      </Link>
    </div>
  )
}
