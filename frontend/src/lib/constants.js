export const SEVERITIES = ['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4']
export const STATUSES = ['Open', 'Investigating', 'Mitigated', 'Resolved']

// Mirrors the backend state machine to decide which controls to show.
// The backend remains the authority and re-validates every transition.
export const TRANSITIONS = {
  Open: ['Investigating'],
  Investigating: ['Mitigated', 'Resolved'],
  Mitigated: ['Resolved', 'Investigating'],
  Resolved: ['Investigating'],
}
