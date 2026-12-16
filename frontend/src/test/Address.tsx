import { useLocation, useNavigate } from 'react-router'

/** Shows the address bar, and offers the browser's back button. */
export function Address() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="address">{pathname + search}</output>
      <button onClick={() => navigate(-1)}>Browser back</button>
    </>
  )
}
