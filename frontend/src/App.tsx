import { Route, Routes } from 'react-router'
import { ListPage } from './pages/ListPage'

export default function App() {
  return (
    <>
      <header className="app-header">
        <h1>Job Application Tracker</h1>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ListPage />} />
        </Routes>
      </main>
    </>
  )
}
