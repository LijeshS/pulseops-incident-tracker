export const SEVERITIES = ['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'];

export const STATUS = Object.freeze({
  OPEN: 'Open',
  INVESTIGATING: 'Investigating',
  MITIGATED: 'Mitigated',
  RESOLVED: 'Resolved',
});
export const STATUSES = Object.values(STATUS);

export const ACTION = Object.freeze({
  INCIDENT_CREATED: 'INCIDENT_CREATED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  FIELDS_UPDATED: 'FIELDS_UPDATED',
  RUNBOOK_ATTACHED: 'RUNBOOK_ATTACHED',
  STEP_COMPLETED: 'STEP_COMPLETED',
  STEP_REOPENED: 'STEP_REOPENED',
  NOTE_ADDED: 'NOTE_ADDED',
});
export const ACTIONS = Object.values(ACTION);
