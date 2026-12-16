import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, RefreshCw, Search } from 'lucide-react'
import { api } from '../api/client.js'
import NewIncidentModal from '../components/NewIncidentModal.jsx'
import SeverityBadge from '../components/SeverityBadge.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { useApp } from '../context/AppContext.js'
import { SEVERITIES, STATUSES } from '../lib/constants.js'
import { formatTime } from '../lib/format.js'

function Kpi({ label, value, tone = 'text-slate-900' }) {
  return (
    <div className="card px-4 py-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</dd>
    </div>
  )
}

const emptyFilters = { search: '', status: '', severity: '', service: '' }

export default function DashboardPage() {
  const { showError, clearError } = useApp()
  const navigate = useNavigate()
  const [incidents, setIncidents] = useState(null)
  const [metrics, setMetrics] = useState(null)
  const [runbooks, setRunbooks] = useState([])
  const [failed, setFailed] = useState(false)
  const [filters, setFilters] = useState(emptyFilters)
  const [creating, setCreating] = useState(false)

  const load = useCallback(
    () =>
      Promise.all([api.listIncidents(), api.getMetrics(), api.listRunbooks()]).then(
        ([list, stats, books]) => {
          setIncidents(list)
          setMetrics(stats)
          setRunbooks(books)
          setFailed(false)
        },
        (err) => {
          setFailed(true)
          showError(err)
        },
      ),
    [showError],
  )

  useEffect(() => {
    load()
  }, [load])

  const update = (key) => (e) => setFilters({ ...filters, [key]: e.target.value })
  const term = filters.search.trim().toLowerCase()
  const visible = (incidents ?? []).filter(
    (i) =>
      (!filters.status || i.status === filters.status) &&
      (!filters.severity || i.severity === filters.severity) &&
      (!filters.service || i.service === filters.service) &&
      (!term || [i.incidentCode, i.title, i.service, i.commander].some((v) => v.toLowerCase().includes(term))),
  )
  const services = [...new Set((incidents ?? []).map((i) => i.service))].sort()
  const filtered = Object.values(filters).some(Boolean)
  const show = (value) => value ?? '—'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">Incidents</h1>
        <button type="button" className="btn" onClick={() => { clearError(); load() }}>
          <RefreshCw className="size-4" aria-hidden /> Refresh
        </button>
        <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> Log New Incident
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open Incidents" value={show(metrics?.totalOpen)} />
        <Kpi label="Active SEV-1/SEV-2" value={show(metrics?.activeSev1Sev2)} tone={metrics?.activeSev1Sev2 ? 'text-red-700' : undefined} />
        <Kpi label="Resolved Count" value={show(metrics?.resolvedCount)} />
        <Kpi label="Avg MTTR (minutes)" value={show(metrics?.avgMttrMinutes)} />
      </dl>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_10rem_12rem]">
        <label className="relative">
          <span className="sr-only">Search incidents</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
          <input type="search" className="field !pl-9" placeholder="Search code, title, service, commander" value={filters.search} onChange={update('search')} />
        </label>
        <select className="field" aria-label="Filter by status" value={filters.status} onChange={update('status')}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="field" aria-label="Filter by severity" value={filters.severity} onChange={update('severity')}>
          <option value="">All severities</option>
          {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="field" aria-label="Filter by service" value={filters.service} onChange={update('service')}>
          <option value="">All services</option>
          {services.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              {['Code', 'Title', 'Severity', 'Status', 'Service', 'Commander', 'Opened'].map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((i) => (
              <tr key={i._id} onClick={() => navigate(`/incidents/${i._id}`)} className="cursor-pointer hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">
                  <Link to={`/incidents/${i._id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-slate-900 underline-offset-2 hover:underline">
                    {i.incidentCode}
                  </Link>
                </td>
                <td className="max-w-xs px-4 py-2.5">{i.title}</td>
                <td className="px-4 py-2.5"><SeverityBadge severity={i.severity} /></td>
                <td className="px-4 py-2.5"><StatusBadge status={i.status} /></td>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-600">{i.service}</td>
                <td className="px-4 py-2.5 text-slate-600">{i.commander}</td>
                <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-500">{formatTime(i.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            {incidents === null ? (failed ? 'Incidents could not be loaded. Use Refresh to try again.' : 'Loading incidents…')
              : filtered ? (
                <>
                  No incidents match these filters.{' '}
                  <button type="button" className="font-medium text-slate-900 underline" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
                </>
              ) : 'No incidents logged yet.'}
          </div>
        )}
      </div>

      {creating && (
        <NewIncidentModal
          runbooks={runbooks}
          onClose={() => setCreating(false)}
          onCreated={(incident) => navigate(`/incidents/${incident._id}`)}
        />
      )}
    </div>
  )
}
