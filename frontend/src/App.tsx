import { Link, Route, Routes } from 'react-router'
import { NotFound } from './components/NotFound'
import { DetailPage } from './pages/DetailPage'
import { ListPage } from './pages/ListPage'

export default function App() {
  return (
    <>
      <header className="app-header">
        <h1>
          <Link to="/">Job Application Tracker</Link>
        </h1>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ListPage />} />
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
