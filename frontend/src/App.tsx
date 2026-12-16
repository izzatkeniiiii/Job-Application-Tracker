import { Link, NavLink, Route, Routes, useLocation } from 'react-router'
import { NotFound } from './components/NotFound'
import { backLink } from './navigation'
import { BoardPage } from './pages/BoardPage'
import { DetailPage } from './pages/DetailPage'
import { ListPage } from './pages/ListPage'
import { useMoves } from './pages/useMoves'

function ViewNav() {
  const { pathname, search, state } = useLocation()
  // The list and the board share one query string, which a detail page holds on their behalf.
  const query = pathname === '/' || pathname === '/board' ? search : backLink(state).search

  return (
    <nav className="view-nav" aria-label="Views">
      <NavLink to={{ pathname: '/', search: query }} end>
        List
      </NavLink>
      <NavLink to={{ pathname: '/board', search: query }} end>
        Board
      </NavLink>
    </nav>
  )
}

export default function App() {
  const moves = useMoves()

  return (
    <>
      <header className="app-header">
        <h1>
          <Link to="/">Job Application Tracker</Link>
        </h1>
        <ViewNav />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ListPage />} />
          <Route path="/board" element={<BoardPage moves={moves} />} />
          <Route path="/applications/:id" element={<DetailPage />} />
          <Route
            path="*"
            element={
              <NotFound title="Page not found" backTo="/">
                There is nothing at this address.
              </NotFound>
            }
          />
        </Routes>
      </main>
    </>
  )
}
