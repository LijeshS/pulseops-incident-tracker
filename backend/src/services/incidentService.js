import Incident from '../models/Incident.js';
import Runbook from '../models/Runbook.js';
import { ACTION, STATUS } from '../domain/constants.js';
import { assertTransition } from '../domain/stateMachine.js';
import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError.js';

const entry = (action, author, note = '') => ({ action, author, note, timestamp: new Date() });

const resolvedError = (incident) =>
  new ConflictError(
    'INCIDENT_RESOLVED',
    `Incident ${incident.incidentCode} is resolved and cannot be modified. Reopen it first.`,
  );

const staleError = (incident) =>
  new ConflictError(
    'INVALID_STATE_TRANSITION',
    `Incident ${incident.incidentCode} was modified by another request. Reload and retry.`,
  );

async function loadRunbook(id) {
  const runbook = await Runbook.findById(id).lean();
  if (!runbook) throw new NotFoundError('RUNBOOK_NOT_FOUND', `Runbook ${id} was not found.`);
  return runbook;
}

/** A detached copy of the runbook's steps: later runbook edits cannot reach it. */
function snapshotSteps(runbook) {
  return [...runbook.steps]
    .sort((a, b) => a.stepOrder - b.stepOrder)
    .map(({ stepOrder, instruction, commandHint }) => ({
      stepOrder,
      instruction,
      commandHint: commandHint ?? '',
      completed: false,
      completedAt: null,
    }));
}

export async function getIncident(id) {
  const incident = await Incident.findById(id);
  if (!incident) throw new NotFoundError('INCIDENT_NOT_FOUND', `Incident ${id} was not found.`);
  return incident;
}

export async function listIncidents({ page, limit, ...filter }) {
  const [items, total] = await Promise.all([
    Incident.find(filter, { timeline: 0, checklistProgress: 0 })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Incident.countDocuments(filter),
  ]);
  return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function createIncident({ author, runbookId, severity, ...fields }) {
  const runbook = runbookId ? await loadRunbook(runbookId) : null;
  const effectiveSeverity = severity ?? runbook?.severityDefault;
  if (!effectiveSeverity) {
    throw new ValidationError('severity is required when no runbook is selected.', [
      { field: 'severity' },
    ]);
  }

  const timeline = [entry(ACTION.INCIDENT_CREATED, author)];
  if (runbook) timeline.push(entry(ACTION.RUNBOOK_ATTACHED, author, runbook.title));

  return Incident.create({
    ...fields,
    severity: effectiveSeverity,
    status: STATUS.OPEN,
    runbookId: runbook?._id ?? null,
    checklistProgress: runbook ? snapshotSteps(runbook) : [],
    timeline,
  });
}

export async function updateIncident(id, { author, runbookId, ...fields }) {
  const incident = await getIncident(id);
  if (incident.status === STATUS.RESOLVED) throw resolvedError(incident);

  const set = {};
  const entries = [];
  const filter = { _id: id, status: incident.status };

  const changed = Object.keys(fields).filter((key) => fields[key] !== incident.get(key));
  for (const key of changed) set[key] = fields[key];
  if (changed.length) {
    entries.push(entry(ACTION.FIELDS_UPDATED, author, `Updated: ${changed.join(', ')}`));
  }

  if (runbookId && String(incident.runbookId) !== runbookId) {
    if (incident.checklistProgress.some((step) => step.completed)) {
      throw new ValidationError(
        'The runbook cannot be replaced after a checklist step has been completed.',
        [],
        'CHECKLIST_IN_PROGRESS',
      );
    }
    const runbook = await loadRunbook(runbookId);
    set.runbookId = runbook._id;
    set.checklistProgress = snapshotSteps(runbook);
    filter['checklistProgress.completed'] = { $ne: true };
    entries.push(entry(ACTION.RUNBOOK_ATTACHED, author, runbook.title));
  }

  if (!entries.length) return incident;

  const updated = await Incident.findOneAndUpdate(
    filter,
    { $set: set, $push: { timeline: { $each: entries } } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw staleError(incident);
  return updated;
}

/** Splits text so that each timeline note stays within the schema's 5000-char limit. */
function chunk(text, size = 4900) {
  const parts = [];
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
  return parts;
}

export async function changeStatus(id, { status: to, author, note, rootCause }) {
  const incident = await getIncident(id);
  assertTransition(incident, to, { note, rootCause });

  const from = incident.status;
  const set = { status: to };
  if (to === STATUS.RESOLVED && rootCause) set.rootCause = rootCause;

  const summary = `${from} -> ${to}`;
  const entries = [entry(ACTION.STATUS_CHANGED, author, note ? `${summary}\n${note}` : summary)];

  if (to === STATUS.MITIGATED) set.mitigatedAt = new Date();
  if (to === STATUS.RESOLVED) set.resolvedAt = new Date();
  if (to === STATUS.INVESTIGATING) {
    // Moving (back) into investigation invalidates the earlier milestones.
    set.mitigatedAt = null;
    set.resolvedAt = null;
    if (from === STATUS.RESOLVED) {
      // The old root cause did not hold. Keep it in the audit trail and require a new one.
      set.rootCause = null;
      for (const part of chunk(incident.rootCause ?? '')) {
        entries.push(entry(ACTION.FIELDS_UPDATED, author, `Previous root cause: ${part}`));
      }
    }
  }

  // Conditioned on the exact document version that was validated, so racing writers get a 409.
  const updated = await Incident.findOneAndUpdate(
    { _id: id, status: from, updatedAt: incident.updatedAt },
    { $set: set, $push: { timeline: { $each: entries } } },
    { returnDocument: 'after' },
  );
  if (!updated) throw staleError(incident);
  return updated;
}

export async function setChecklistStep(id, stepOrder, { completed, author }) {
  const updated = await Incident.findOneAndUpdate(
    {
      _id: id,
      status: { $ne: STATUS.RESOLVED },
      checklistProgress: { $elemMatch: { stepOrder, completed: !completed } },
    },
    {
      $set: {
        'checklistProgress.$.completed': completed,
        'checklistProgress.$.completedAt': completed ? new Date() : null,
      },
      $push: {
        timeline: entry(
          completed ? ACTION.STEP_COMPLETED : ACTION.STEP_REOPENED,
          author,
          `Step ${stepOrder}`,
        ),
      },
    },
    { returnDocument: 'after' },
  );
  if (updated) return updated;

  // Nothing matched: work out whether that is an error or an idempotent retry.
  const incident = await getIncident(id);
  if (incident.status === STATUS.RESOLVED) throw resolvedError(incident);
  if (!incident.checklistProgress.some((step) => step.stepOrder === stepOrder)) {
    throw new NotFoundError(
      'CHECKLIST_STEP_NOT_FOUND',
      `Incident ${incident.incidentCode} has no checklist step ${stepOrder}.`,
    );
  }
  return incident;
}

export async function addNote(id, { note, author }) {
  const newEntry = entry(ACTION.NOTE_ADDED, author, note);
  const updated = await Incident.findByIdAndUpdate(id, { $push: { timeline: newEntry } });
  if (!updated) throw new NotFoundError('INCIDENT_NOT_FOUND', `Incident ${id} was not found.`);
  return newEntry;
}

export async function getMetrics({ service, from, to } = {}) {
  const match = {};
  if (service) match.service = service;
  if (from || to) {
    match.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  }

  const active = { status: { $ne: STATUS.RESOLVED } };
  const [result] = await Incident.aggregate([
    { $match: match },
    {
      $facet: {
        open: [{ $match: active }, { $count: 'n' }],
        activeHighSeverity: [
          { $match: { ...active, severity: { $in: ['SEV-1', 'SEV-2'] } } },
          { $count: 'n' },
        ],
        resolved: [{ $match: { status: STATUS.RESOLVED } }, { $count: 'n' }],
        mttr: [
          { $match: { status: STATUS.RESOLVED, resolvedAt: { $type: 'date' } } },
          {
            $group: {
              _id: null,
              minutes: { $avg: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 60000] } },
            },
          },
        ],
      },
    },
  ]);

  const minutes = result.mttr[0]?.minutes;
  return {
    totalOpen: result.open[0]?.n ?? 0,
    activeSev1Sev2: result.activeHighSeverity[0]?.n ?? 0,
    resolvedCount: result.resolved[0]?.n ?? 0,
    avgMttrMinutes: minutes == null ? null : Math.round(minutes * 100) / 100,
  };
}
