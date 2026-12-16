import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import App from '../App'
import { Address } from './Address'

/** Renders the whole app. Earlier URLs are the history behind the last one, which is shown. */
export function renderApp(...history: string[]) {
  render(
    <MemoryRouter initialEntries={history.length ? history : ['/']} useTransitions={false}>
      <App />
      <Address />
    </MemoryRouter>,
  )
}

export const address = () => screen.getByTestId('address').textContent
export const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }))
