import { ConflictError, ValidationError } from '../errors/AppError.js';
import { STATUS } from './constants.js';

export const TRANSITIONS = Object.freeze({
  [STATUS.OPEN]: [STATUS.INVESTIGATING],
  [STATUS.INVESTIGATING]: [STATUS.MITIGATED, STATUS.RESOLVED],
  [STATUS.MITIGATED]: [STATUS.RESOLVED, STATUS.INVESTIGATING],
  [STATUS.RESOLVED]: [STATUS.INVESTIGATING],
});

/**
 * Throws if the move is illegal (409) or a guardrail is unmet (400).
 * Legality is checked before guardrails.
 */
export function assertTransition(incident, to, { note, rootCause } = {}) {
  const from = incident.status;
  const allowed = TRANSITIONS[from] ?? [];

  if (!allowed.includes(to)) {
    throw new ConflictError(
      'INVALID_STATE_TRANSITION',
      `Cannot move incident ${incident.incidentCode} from ${from} to ${to}.`,
      [{ from, to, allowed }],
    );
  }
  if (to === STATUS.RESOLVED && !(rootCause ?? incident.rootCause)?.trim()) {
    throw new ValidationError(
      'A non-empty rootCause is required to resolve an incident.',
      [{ field: 'rootCause' }],
      'ROOT_CAUSE_REQUIRED',
    );
  }
  if (from === STATUS.RESOLVED && !note?.trim()) {
    throw new ValidationError(
      'A non-empty regression note is required to reopen a resolved incident.',
      [{ field: 'note' }],
      'REGRESSION_NOTE_REQUIRED',
    );
  }
}
