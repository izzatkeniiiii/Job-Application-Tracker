import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { StatusBadge } from './StatusBadge'

test.each([
  ['wishlist', 'Wishlist'],
  ['applied', 'Applied'],
  ['interviewing', 'Interviewing'],
  ['offer', 'Offer'],
  ['rejected', 'Rejected'],
  ['ghosted', 'Ghosted'],
] as const)('the %s badge says "%s", so it does not rely on color', (status, label) => {
  render(<StatusBadge status={status} />)

  expect(screen.getByText(label)).toBeTruthy()
})
