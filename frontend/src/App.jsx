import { useEffect, useSyncExternalStore } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Activity, AlertCircle, BookOpen, LayoutDashboard, X } from 'lucide-react'
import { loadingStore } from './api/client.js'
import { useApp } from './context/AppContext.js'
import DashboardPage from './pages/DashboardPage.jsx'
import IncidentDetailPage from './pages/IncidentDetailPage.jsx'
import RunbooksPage from './pages/RunbooksPage.jsx'

const linkClass = ({ isActive }) =>
  `flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
  }`

export default function App() {
  const loading = useSyncExternalStore(loadingStore.subscribe, loadingStore.isLoading)
  const { author, setAuthor, authorInput, error, clearError } = useApp()
  const { pathname } = useLocation()

  useEffect(clearError, [pathname, clearError])

  const onIncidents = pathname === '/' || pathname.startsWith('/incidents')

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
          <Link to="/" className="flex items-center gap-2 text-white">
            <Activity className="size-5 text-red-400" aria-hidden />
            <span className="font-semibold tracking-tight">PulseOps</span>
          </Link>
          <nav className="flex gap-1">
            <NavLink to="/" className={() => linkClass({ isActive: onIncidents })}>
              <LayoutDashboard className="size-4" aria-hidden /> Incidents Dashboard
            </NavLink>
            <NavLink to="/runbooks" className={linkClass}>
              <BookOpen className="size-4" aria-hidden /> Runbooks Library
            </NavLink>
          </nav>
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-300">
            Acting as
            <input
              ref={authorInput}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              maxLength={120}
              placeholder="Your name"
              className="w-40 rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-slate-400 focus:outline-none"
            />
          </label>
        </div>
        <div className="h-0.5 overflow-hidden" role="status">
          {loading && (
            <>
              <div className="h-full animate-pulse bg-red-400" />
              <span className="sr-only">Loading</span>
            </>
          )}
        </div>
      </header>

      {error && (
        <div className="mx-auto max-w-7xl px-4 pt-4">
          <div role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={clearError} aria-label="Dismiss error">
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/incidents/:id" element={<IncidentDetailPage />} />
          <Route path="/runbooks" element={<RunbooksPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
