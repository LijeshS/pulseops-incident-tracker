/** End-to-end over HTTP against a real MongoDB, in a throwaway database. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import Incident from '../../src/models/Incident.js';
import Runbook from '../../src/models/Runbook.js';

// Always a fresh, uniquely named database: it is dropped at the end.
const dbName = `pulseops_test_${process.pid}_${Date.now()}`;
let server, base, runbook, incident, ownsDb = false;

async function api(method, path, body) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  const json = res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, text, ...json };
}
const move = (status, extra = {}) =>
  api('PATCH', `/incidents/${incident._id}/status`, { status, author: 'tester', ...extra });

describe('PulseOps API', () => {
  before(async () => {
    await connectDB(`mongodb://127.0.0.1:27017/${dbName}`);
    ownsDb = mongoose.connection.name === dbName;
    assert.ok(ownsDb);
    await Promise.all([Incident.init(), Runbook.init()]);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (ownsDb) await mongoose.connection.dropDatabase();
    await disconnectDB();
  });

  it('returns a null MTTR with no data', async () => {
    const res = await api('GET', '/incidents/metrics');
    assert.deepEqual(res.data, { totalOpen: 0, activeSev1Sev2: 0, resolvedCount: 0, avgMttrMinutes: null });
  });

  it('creates a runbook', async () => {
    const res = await api('POST', '/runbooks', {
      title: 'Test runbook', service: 'Auth-Service', severityDefault: 'SEV-2',
      steps: [{ stepOrder: 2, instruction: 'second' }, { stepOrder: 1, instruction: 'first' }],
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.service, 'auth-service');
    assert.deepEqual(res.data.steps.map((s) => s.stepOrder), [1, 2]);
    runbook = res.data;
  });

  it('creates INC-1001 with a snapshot and the runbook default severity', async () => {
    const res = await api('POST', '/incidents', {
      title: 'Logins failing', service: 'auth-service', commander: 'Ana', author: 'Ana', runbookId: runbook._id,
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.incidentCode, 'INC-1001');
    assert.equal(res.data.severity, 'SEV-2');
    assert.equal(res.data.checklistProgress.length, 2);
    incident = res.data;
  });

  it('keeps the snapshot when the runbook is edited or deleted', async () => {
    const edit = await api('PATCH', `/runbooks/${runbook._id}`, { steps: [{ stepOrder: 1, instruction: 'rewritten' }] });
    assert.equal(edit.status, 200);
    assert.equal((await api('DELETE', `/runbooks/${runbook._id}`)).status, 204);
    const res = await api('GET', `/incidents/${incident._id}`);
    assert.deepEqual(res.data.checklistProgress.map((s) => s.instruction), ['first', 'second']);
  });

  it('allocates unique sequential codes under concurrent creates', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, () => api('POST', '/incidents', {
      title: 'Burst', service: 'burst', severity: 'SEV-4', commander: 'Ana', author: 'Ana',
    })));
    const codes = all.map((r) => r.data?.incidentCode).sort();
    assert.deepEqual(codes, Array.from({ length: 20 }, (_, i) => `INC-${1002 + i}`));
  });

  it('toggles a step, logs it, and treats a retry as a no-op', async () => {
    const path = `/incidents/${incident._id}/checklist/1`;
    const on = await api('PATCH', path, { completed: true, author: 'tester' });
    assert.ok(on.data.checklistProgress[0].completedAt);
    assert.equal(on.data.timeline.at(-1).action, 'STEP_COMPLETED');
    const retry = await api('PATCH', path, { completed: true, author: 'tester' });
    assert.equal(retry.data.timeline.length, on.data.timeline.length);
    const off = await api('PATCH', path, { completed: false, author: 'tester' });
    assert.equal(off.data.checklistProgress[0].completedAt, null);
    assert.equal(off.data.timeline.at(-1).action, 'STEP_REOPENED');
  });

  it('404s on an unknown step', async () => {
    const res = await api('PATCH', `/incidents/${incident._id}/checklist/99`, { completed: true, author: 't' });
    assert.equal(res.status, 404);
    assert.equal(res.error.code, 'CHECKLIST_STEP_NOT_FOUND');
  });

  it('refuses to replace a runbook once a step is completed', async () => {
    const other = await api('POST', '/runbooks', {
      title: 'Other', service: 'x', severityDefault: 'SEV-3', steps: [{ stepOrder: 1, instruction: 'a' }],
    });
    await api('PATCH', `/incidents/${incident._id}/checklist/1`, { completed: true, author: 'tester' });
    const res = await api('PATCH', `/incidents/${incident._id}`, { author: 't', runbookId: other.data._id });
    assert.equal(res.status, 400);
    assert.equal(res.error.code, 'CHECKLIST_IN_PROGRESS');
  });

  it('409s on Open -> Resolved', async () => {
    const res = await move('Resolved', { rootCause: 'x' });
    assert.equal(res.status, 409);
    assert.equal(res.error.code, 'INVALID_STATE_TRANSITION');
  });

  it('refuses a post-mortem before resolution', async () => {
    const res = await api('GET', `/incidents/${incident._id}/postmortem`);
    assert.equal(res.status, 409);
    assert.equal(res.error.code, 'INCIDENT_NOT_RESOLVED');
  });

  it('sets and clears mitigatedAt across Mitigated <-> Investigating', async () => {
    assert.equal((await move('Investigating')).status, 200);
    assert.ok((await move('Mitigated')).data.mitigatedAt);
    assert.equal((await move('Investigating')).data.mitigatedAt, null);
    assert.ok((await move('Mitigated')).data.mitigatedAt);
  });

  it('400s when resolving without a rootCause', async () => {
    for (const extra of [{}, { rootCause: '   ' }]) {
      const res = await move('Resolved', extra);
      assert.equal(res.status, 400);
      assert.equal(res.error.code, 'ROOT_CAUSE_REQUIRED');
    }
  });

  it('resolves with a rootCause', async () => {
    const res = await move('Resolved', { rootCause: 'Expired signing key' });
    assert.equal(res.status, 200);
    assert.ok(res.data.resolvedAt);
    assert.equal(res.data.timeline.at(-1).action, 'STATUS_CHANGED');
  });

  it('computes MTTR in minutes', async () => {
    const t0 = new Date('2026-01-01T00:00:00Z');
    await Incident.collection.updateOne(
      { incidentCode: 'INC-1001' },
      { $set: { createdAt: t0, resolvedAt: new Date(+t0 + 90 * 60000) } },
    );
    const res = await api('GET', '/incidents/metrics');
    assert.deepEqual(res.data, { totalOpen: 20, activeSev1Sev2: 0, resolvedCount: 1, avgMttrMinutes: 90 });
  });

  it('freezes a resolved incident but still accepts notes', async () => {
    const edit = await api('PATCH', `/incidents/${incident._id}`, { author: 't', title: 'Changed' });
    assert.equal(edit.error.code, 'INCIDENT_RESOLVED');
    const step = await api('PATCH', `/incidents/${incident._id}/checklist/2`, { completed: true, author: 't' });
    assert.equal(step.error.code, 'INCIDENT_RESOLVED');
    const note = await api('POST', `/incidents/${incident._id}/notes`, { author: 't', note: 'Follow-up <b>filed</b> | ok' });
    assert.equal(note.status, 201);
  });

  it('downloads the post-mortem as Markdown', async () => {
    const res = await api('GET', `/incidents/${incident._id}/postmortem`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/markdown/);
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="INC-1001-postmortem.md"');
    assert.match(res.text, /Expired signing key/);
    assert.match(res.text, /1 of 2 steps completed/);
    assert.match(res.text, /&lt;b>filed&lt;\/b> \\\| ok/);
  });

  it('reopens only with a regression note, preserving the old root cause in the timeline', async () => {
    const bare = await move('Investigating');
    assert.equal(bare.status, 400);
    assert.equal(bare.error.code, 'REGRESSION_NOTE_REQUIRED');
    const res = await move('Investigating', { note: 'Failures are back' });
    assert.equal(res.status, 200);
    assert.equal(res.data.rootCause, null);
    assert.equal(res.data.resolvedAt, null);
    assert.equal(res.data.mitigatedAt, null);
    assert.ok(res.data.timeline.some((e) => e.note === 'Previous root cause: Expired signing key'));
    assert.equal((await move('Resolved')).error.code, 'ROOT_CAUSE_REQUIRED');
  });

  it('lets only one of two racing transitions win', async () => {
    const results = await Promise.all([move('Mitigated'), move('Mitigated')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });

  it('uses the standard envelope for validation, 404 and malformed JSON', async () => {
    const cases = [
      [await api('GET', '/incidents/not-an-id'), 400, 'VALIDATION_ERROR'],
      [await api('GET', '/incidents/0123456789abcdef01234567'), 404, 'INCIDENT_NOT_FOUND'],
      [await api('GET', '/runbooks/0123456789abcdef01234567'), 404, 'RUNBOOK_NOT_FOUND'],
      [await api('GET', '/nope'), 404, 'ROUTE_NOT_FOUND'],
      [await api('POST', '/incidents', '{bad'), 400, 'VALIDATION_ERROR'],
      [await api('PATCH', `/incidents/${incident._id}`, { author: 't', status: 'Resolved' }), 400, 'VALIDATION_ERROR'],
      [await api('GET', '/incidents?status[$ne]=Open'), 400, 'VALIDATION_ERROR'],
    ];
    for (const [res, status, code] of cases) {
      assert.equal(res.status, status);
      assert.equal(res.success, false);
      assert.equal(res.error.code, code);
      assert.ok(res.error.message);
      assert.ok(Array.isArray(res.error.details));
    }
  });
});
