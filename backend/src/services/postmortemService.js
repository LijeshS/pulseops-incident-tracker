import { STATUS } from '../domain/constants.js';
import { ConflictError } from '../errors/AppError.js';

const fmtTime = (date) =>
  date ? `${new Date(date).toISOString().slice(0, 19).replace('T', ' ')} UTC` : 'n/a';

function fmtDuration(start, end) {
  if (!start || !end) return 'n/a';
  const total = Math.round((new Date(end) - new Date(start)) / 60000);
  const h = Math.floor(total / 60);
  return h ? `${h}h ${total % 60}m` : `${total}m`;
}

// User text is untrusted: neutralise raw HTML, and keep single-line fields on one line.
const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const inline = (text) => safe(text).replace(/\s*[\r\n]+\s*/g, ' ');
// Backslashes first, otherwise a literal `\|` would become `\\|` and split the cell.
const cell = (text) => inline(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

export function generatePostmortem(incident) {
  if (incident.status !== STATUS.RESOLVED) {
    throw new ConflictError(
      'INCIDENT_NOT_RESOLVED',
      `A post-mortem can only be exported once ${incident.incidentCode} is resolved.`,
      [{ status: incident.status }],
    );
  }

  const steps = incident.checklistProgress;
  const done = steps.filter((s) => s.completed).length;
  const checklist = steps.length
    ? [
        `${done} of ${steps.length} steps completed.`,
        '',
        ...steps.map(
          (s) =>
            `- [${s.completed ? 'x' : ' '}] **Step ${s.stepOrder}.** ${inline(s.instruction)}` +
            (s.completed ? ` _(completed ${fmtTime(s.completedAt)})_` : ' _(not completed)_'),
        ),
      ]
    : ['_No runbook was attached to this incident._'];

  const timeline = [...incident.timeline]
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .map((e) => `| ${fmtTime(e.timestamp)} | ${e.action} | ${cell(e.author)} | ${cell(e.note || '-')} |`);

  const markdown = [
    `# Post-mortem: ${incident.incidentCode} - ${inline(incident.title)}`,
    '',
    '## Summary',
    '',
    '| Field | Value |',
    '|---|---|',
    `| Service | ${cell(incident.service)} |`,
    `| Severity | ${incident.severity} |`,
    `| Commander | ${cell(incident.commander)} |`,
    `| Opened | ${fmtTime(incident.createdAt)} |`,
    `| Mitigated | ${fmtTime(incident.mitigatedAt)} |`,
    `| Resolved | ${fmtTime(incident.resolvedAt)} |`,
    `| Time to mitigate | ${fmtDuration(incident.createdAt, incident.mitigatedAt)} |`,
    `| Time to resolve | ${fmtDuration(incident.createdAt, incident.resolvedAt)} |`,
    '',
    '## Root cause',
    '',
    safe(incident.rootCause),
    '',
    '## Runbook execution',
    '',
    ...checklist,
    '',
    '## Timeline',
    '',
    '| Time | Event | Author | Note |',
    '|---|---|---|---|',
    ...timeline,
    '',
    '## Follow-up action items',
    '',
    '- [ ] _To be completed by the team_',
    '',
  ].join('\n');

  return { filename: `${incident.incidentCode}-postmortem.md`, markdown };
}
