// In production the API is served from the same origin as the app, under /api.
const DEFAULT_URL = import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'
const BASE_URL = (import.meta.env.VITE_API_URL || DEFAULT_URL).replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN_ERROR', details = [] } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

// In-flight request count, for the global loading indicator.
let inFlight = 0
const listeners = new Set()
function track(delta) {
  inFlight += delta
  listeners.forEach((listener) => listener())
}
export const loadingStore = {
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  isLoading: () => inFlight > 0,
}

function describe(error) {
  const fields = (error.details ?? [])
    .filter((d) => d.message)
    .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
  return fields.length ? `${error.message} ${fields.join('; ')}` : error.message
}

async function request(path, { method = 'GET', body, query, as = 'envelope' } = {}) {
  const params = new URLSearchParams(query).toString()
  track(1)
  try {
    let res, text
    try {
      res = await fetch(`${BASE_URL}${path}${params ? `?${params}` : ''}`, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      text = await res.text()
    } catch {
      throw new ApiError(`Cannot reach the PulseOps API at ${BASE_URL}. Is the backend running?`, {
        code: 'NETWORK_ERROR',
      })
    }

    if (res.ok && as === 'text') return text

    let payload = null
    if (text) {
      try {
        payload = JSON.parse(text)
      } catch {
        // Handled below: a proxy or wrong server may answer with HTML.
      }
    }

    if (!res.ok || payload?.success === false) {
      const error = payload?.error
      if (error?.message) {
        throw new ApiError(describe(error), { status: res.status, code: error.code, details: error.details })
      }
      throw new ApiError(`Request failed with HTTP ${res.status}.`, { status: res.status })
    }
    if (text && !payload) {
      throw new ApiError('The server returned a response that is not JSON. Check VITE_API_URL.', {
        status: res.status,
      })
    }
    return payload
  } finally {
    track(-1)
  }
}

const data = (promise) => promise.then((payload) => payload?.data)

async function fetchAllPages(path) {
  const items = []
  for (let page = 1; ; page += 1) {
    const payload = await request(path, { query: { page, limit: 100 } })
    items.push(...payload.data)
    if (page >= payload.meta.totalPages) return items
  }
}

const incident = (id) => `/incidents/${encodeURIComponent(id)}`

export const api = {
  listIncidents: () => fetchAllPages('/incidents'),
  getMetrics: () => data(request('/incidents/metrics')),
  getIncident: (id) => data(request(incident(id))),
  createIncident: (body) => data(request('/incidents', { method: 'POST', body })),
  changeStatus: (id, body) => data(request(`${incident(id)}/status`, { method: 'PATCH', body })),
  setStep: (id, stepOrder, body) =>
    data(request(`${incident(id)}/checklist/${stepOrder}`, { method: 'PATCH', body })),
  addNote: (id, body) => data(request(`${incident(id)}/notes`, { method: 'POST', body })),
  getPostmortem: (id) => request(`${incident(id)}/postmortem`, { as: 'text' }),
  listRunbooks: () => fetchAllPages('/runbooks'),
  createRunbook: (body) => data(request('/runbooks', { method: 'POST', body })),
}
