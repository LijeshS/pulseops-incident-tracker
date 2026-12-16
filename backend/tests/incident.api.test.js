/**
 * API integration tests against an isolated MongoDB database.
 * Requires MongoDB on 127.0.0.1:27017. Only ever touches the `pulseops_test` database.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Counter from '../src/models/Counter.js';
import Incident from '../src/models/Incident.js';
import Runbook from '../src/models/Runbook.js';

const TEST_DB = 'pulseops_test';
const TEST_URI = `mongodb://127.0.0.1:27017/${TEST_DB}`;
const models = [Incident, Runbook, Counter];
const api = request(app);

async function dropTestCollections() {
  // Hard guard: never drop anything outside the test database.
  assert.equal(mongoose.connection.name, TEST_DB);
  const existing = new Set(
    (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name),
  );
  for (const model of models) {
    if (existing.has(model.collection.name)) await model.collection.drop();
  }
}

const runbookBody = {
  title: 'Auth service: login failures',
  service: 'auth-service',
  severityDefault: 'SEV-2',
  steps: [
    { stepOrder: 1, instruction: 'Check error rates', commandHint: 'kubectl logs deploy/auth' },
    { stepOrder: 2, instruction: 'Roll back the deploy', commandHint: 'kubectl rollout undo deploy/auth' },
  ],
};

async function createRunbook(overrides = {}) {
  const res = await api.post('/api/runbooks').send({ ...runbookBody, ...overrides }).expect(201);
  return res.body.data;
}

async function createIncident(overrides = {}) {
  const res = await api
    .post('/api/incidents')
    .send({
      title: 'Logins returning 500',
      service: 'auth-service',
      severity: 'SEV-2',
      commander: 'Priya',
      author: 'Priya',
      ...overrides,
    })
    .expect(201);
  return res.body.data;
}

const transition = (id, status, extra = {}) =>
  api.patch(`/api/incidents/${id}/status`).send({ status, author: 'Priya', ...extra });
const setStep = (id, stepOrder, completed) =>
  api.patch(`/api/incidents/${id}/checklist/${stepOrder}`).send({ completed, author: 'Priya' });
const fetchIncident = async (id) => (await api.get(`/api/incidents/${id}`).expect(200)).body.data;

function assertError(res, status, code) {
  assert.equal(res.status, status);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, 'string');
  assert.ok(Array.isArray(res.body.error.details));
}

describe('Incident API', () => {
  before(async () => {
    await connectDB(TEST_URI);
    await dropTestCollections();
    await Promise.all(models.map((m) => m.init()));
  });

  beforeEach(async () => {
    await Promise.all(models.map((m) => m.deleteMany({})));
  });

  after(async () => {
    try {
      if (mongoose.connection.readyState === 1) await dropTestCollections();
    } finally {
      await disconnectDB();
    }
  });

  describe('runbook snapshots', () => {
    it('POST /api/runbooks creates a runbook', async () => {
      const runbook = await createRunbook();
      assert.match(runbook._id, /^[a-f\d]{24}$/);
      assert.equal(runbook.service, 'auth-service');
      assert.deepEqual(runbook.steps, runbookBody.steps);
    });

    it('POST /api/incidents with runbookId snapshots the steps as uncompleted', async () => {
      const runbook = await createRunbook();
      const incident = await createIncident({ runbookId: runbook._id });

      assert.equal(incident.runbookId, runbook._id);
      assert.deepEqual(
        incident.checklistProgress,
        runbookBody.steps.map((s) => ({ ...s, completed: false, completedAt: null })),
      );
      assert.deepEqual(
        incident.timeline.map((e) => e.action),
        ['INCIDENT_CREATED', 'RUNBOOK_ATTACHED'],
      );
    });

    it('editing the original runbook does not mutate the incident checklist', async () => {
      const runbook = await createRunbook();
      const incident = await createIncident({ runbookId: runbook._id });

      await api
        .patch(`/api/runbooks/${runbook._id}`)
        .send({ steps: [{ stepOrder: 1, instruction: 'Completely different', commandHint: 'rm cache' }] })
        .expect(200);

      const after = await fetchIncident(incident._id);
      assert.deepEqual(after.checklistProgress, incident.checklistProgress);
    });

    it('deleting the original runbook does not mutate the incident checklist', async () => {
      const runbook = await createRunbook();
      const incident = await createIncident({ runbookId: runbook._id });

      await api.delete(`/api/runbooks/${runbook._id}`).expect(204);

      const after = await fetchIncident(incident._id);
      assert.deepEqual(after.checklistProgress, incident.checklistProgress);
    });

    it('re-sending the same runbookId in uppercase does not re-snapshot the checklist', async () => {
      const runbook = await createRunbook();
      const incident = await createIncident({ runbookId: runbook._id });
      await api
        .patch(`/api/runbooks/${runbook._id}`)
        .send({ steps: [{ stepOrder: 1, instruction: 'Completely different' }] })
        .expect(200);

      await api
        .patch(`/api/incidents/${incident._id}`)
        .send({ author: 'Priya', runbookId: runbook._id.toUpperCase() })
        .expect(200);

      const after = await fetchIncident(incident._id);
      assert.deepEqual(after.checklistProgress, incident.checklistProgress);
      assert.equal(after.timeline.length, incident.timeline.length);
    });
  });

  describe('invalid state transitions', () => {
    it('Open -> Resolved returns 409', async () => {
      const { _id } = await createIncident();
      const res = await transition(_id, 'Resolved', { rootCause: 'Even with a root cause' });

      assertError(res, 409, 'INVALID_STATE_TRANSITION');
      assert.deepEqual(res.body.error.details, [
        { from: 'Open', to: 'Resolved', allowed: ['Investigating'] },
      ]);
    });

    for (const [label, extra] of [
      ['missing', {}],
      ['empty', { rootCause: '' }],
      ['whitespace-only', { rootCause: '   ' }],
    ]) {
      it(`Investigating -> Resolved with ${label} rootCause returns 400`, async () => {
        const { _id } = await createIncident();
        await transition(_id, 'Investigating').expect(200);

        assertError(await transition(_id, 'Resolved', extra), 400, 'ROOT_CAUSE_REQUIRED');
      });
    }

    for (const [label, extra] of [
      ['missing', {}],
      ['empty', { note: '' }],
      ['whitespace-only', { note: '   ' }],
    ]) {
      it(`Resolved -> Investigating with ${label} note returns 400`, async () => {
        const { _id } = await createIncident();
        await transition(_id, 'Investigating').expect(200);
        await transition(_id, 'Resolved', { rootCause: 'Bad deploy' }).expect(200);

        assertError(await transition(_id, 'Investigating', extra), 400, 'REGRESSION_NOTE_REQUIRED');
      });
    }

    it('a rejected transition leaves the incident and its timeline unchanged', async () => {
      const { _id } = await createIncident();
      await transition(_id, 'Investigating').expect(200);
      const snapshot = await fetchIncident(_id);

      await transition(_id, 'Resolved').expect(400);
      await transition(_id, 'Open').expect(409);

      assert.deepEqual(await fetchIncident(_id), snapshot);
    });
  });

  describe('full lifecycle', () => {
    it('Open -> Investigating -> Mitigated -> Resolved, with a step, a note and a complete audit trail', async () => {
      const runbook = await createRunbook();
      const { _id, status } = await createIncident({ runbookId: runbook._id });
      assert.equal(status, 'Open');

      let res = await transition(_id, 'Investigating').expect(200);
      assert.equal(res.body.data.status, 'Investigating');
      assert.equal(res.body.data.mitigatedAt, null);
      assert.equal(res.body.data.resolvedAt, null);

      res = await setStep(_id, 1, true).expect(200);
      assert.equal(res.body.data.checklistProgress[0].completed, true);
      assert.ok(Date.parse(res.body.data.checklistProgress[0].completedAt));
      assert.equal(res.body.data.checklistProgress[1].completed, false);

      res = await setStep(_id, 1, false).expect(200);
      assert.equal(res.body.data.checklistProgress[0].completed, false);
      assert.equal(res.body.data.checklistProgress[0].completedAt, null);

      await setStep(_id, 1, true).expect(200);

      res = await api
        .post(`/api/incidents/${_id}/notes`)
        .send({ author: 'Marcus', note: 'Errors started with the 14:02 deploy' })
        .expect(201);
      assert.equal(res.body.data.action, 'NOTE_ADDED');

      res = await transition(_id, 'Mitigated', { note: 'Rolled back' }).expect(200);
      assert.equal(res.body.data.status, 'Mitigated');
      assert.ok(Date.parse(res.body.data.mitigatedAt));
      assert.equal(res.body.data.resolvedAt, null);

      res = await transition(_id, 'Resolved', { rootCause: 'Connection pool set to 5' }).expect(200);
      assert.equal(res.body.data.status, 'Resolved');
      assert.equal(res.body.data.rootCause, 'Connection pool set to 5');
      assert.ok(Date.parse(res.body.data.resolvedAt));

      const { timeline } = await fetchIncident(_id);
      assert.deepEqual(
        timeline.map(({ action, author, note }) => [action, author, note]),
        [
          ['INCIDENT_CREATED', 'Priya', ''],
          ['RUNBOOK_ATTACHED', 'Priya', runbookBody.title],
          ['STATUS_CHANGED', 'Priya', 'Open -> Investigating'],
          ['STEP_COMPLETED', 'Priya', 'Step 1'],
          ['STEP_REOPENED', 'Priya', 'Step 1'],
          ['STEP_COMPLETED', 'Priya', 'Step 1'],
          ['NOTE_ADDED', 'Marcus', 'Errors started with the 14:02 deploy'],
          ['STATUS_CHANGED', 'Priya', 'Investigating -> Mitigated\nRolled back'],
          ['STATUS_CHANGED', 'Priya', 'Mitigated -> Resolved'],
        ],
      );
      const times = timeline.map((e) => Date.parse(e.timestamp));
      assert.ok(times.every(Number.isFinite));
      assert.deepEqual(times, [...times].sort((a, b) => a - b));
    });

    it('repeating a checklist update is idempotent and adds no audit entry', async () => {
      const runbook = await createRunbook();
      const { _id } = await createIncident({ runbookId: runbook._id });

      const first = await setStep(_id, 1, true).expect(200);
      const retry = await setStep(_id, 1, true).expect(200);

      assert.deepEqual(retry.body.data.timeline, first.body.data.timeline);
    });

    it('an unknown stepOrder returns 404', async () => {
      const runbook = await createRunbook();
      const { _id } = await createIncident({ runbookId: runbook._id });

      assertError(await setStep(_id, 99, true), 404, 'CHECKLIST_STEP_NOT_FOUND');
    });

    it('the checklist is frozen once the incident is resolved', async () => {
      const runbook = await createRunbook();
      const { _id } = await createIncident({ runbookId: runbook._id });
      await transition(_id, 'Investigating').expect(200);
      await transition(_id, 'Resolved', { rootCause: 'Bad deploy' }).expect(200);

      assertError(await setStep(_id, 1, true), 409, 'INCIDENT_RESOLVED');
    });
  });

  describe('GET /api/incidents/metrics', () => {
    const t0 = new Date('2026-03-01T00:00:00Z');
    const after = (minutes) => new Date(t0.getTime() + minutes * 60_000);
    let seq = 0;
    // Inserted directly so that createdAt and resolvedAt are exact.
    const fixture = (status, severity, extra = {}) => ({
      incidentCode: `INC-${9000 + (seq += 1)}`,
      title: 'Fixture',
      service: 'payments',
      commander: 'Test',
      status,
      severity,
      createdAt: t0,
      resolvedAt: null,
      ...extra,
    });
    const metrics = async (query = {}) =>
      (await api.get('/api/incidents/metrics').query(query).expect(200)).body.data;

    it('returns zero counts and a null MTTR for an empty database', async () => {
      assert.deepEqual(await metrics(), {
        totalOpen: 0, activeSev1Sev2: 0, resolvedCount: 0, avgMttrMinutes: null,
      });
    });

    it('counts every unresolved status as open, and only unresolved SEV-1/SEV-2 as active', async () => {
      await Incident.collection.insertMany([
        fixture('Open', 'SEV-1'),
        fixture('Investigating', 'SEV-2'),
        fixture('Mitigated', 'SEV-1'),
        fixture('Open', 'SEV-3'),
        fixture('Investigating', 'SEV-4'),
        fixture('Resolved', 'SEV-1', { resolvedAt: after(30) }),
      ]);

      assert.deepEqual(await metrics(), {
        totalOpen: 5, activeSev1Sev2: 3, resolvedCount: 1, avgMttrMinutes: 30,
      });
    });

    it('averages resolvedAt - createdAt over resolved incidents only', async () => {
      await Incident.collection.insertMany([
        fixture('Resolved', 'SEV-1', { resolvedAt: after(30) }),
        fixture('Resolved', 'SEV-3', { resolvedAt: after(90) }),
        fixture('Resolved', 'SEV-4', { resolvedAt: after(240) }),
        fixture('Open', 'SEV-2'),
      ]);

      assert.equal((await metrics()).avgMttrMinutes, 120);
    });

    it('rounds MTTR to two decimal places', async () => {
      await Incident.collection.insertMany([
        fixture('Resolved', 'SEV-1', { resolvedAt: after(10) }),
        fixture('Resolved', 'SEV-1', { resolvedAt: after(10) }),
        fixture('Resolved', 'SEV-1', { resolvedAt: after(11) }),
      ]);

      assert.equal((await metrics()).avgMttrMinutes, 10.33);
    });

    it('applies the service filter', async () => {
      await Incident.collection.insertMany([
        fixture('Resolved', 'SEV-1', { resolvedAt: after(20) }),
        fixture('Resolved', 'SEV-1', { resolvedAt: after(500), service: 'search' }),
      ]);

      assert.deepEqual(await metrics({ service: 'payments' }), {
        totalOpen: 0, activeSev1Sev2: 0, resolvedCount: 1, avgMttrMinutes: 20,
      });
    });

    it('stops counting a reopened incident as resolved', async () => {
      const { _id } = await createIncident();
      await transition(_id, 'Investigating').expect(200);
      await transition(_id, 'Resolved', { rootCause: 'Bad deploy' }).expect(200);
      assert.equal((await metrics()).resolvedCount, 1);

      await transition(_id, 'Investigating', { note: 'It came back' }).expect(200);

      assert.deepEqual(await metrics(), {
        totalOpen: 1, activeSev1Sev2: 1, resolvedCount: 0, avgMttrMinutes: null,
      });
    });
  });

  describe('GET /api/incidents/:id/postmortem', () => {
    async function resolvedIncident(note = 'Error spike matches the deploy') {
      const { _id, incidentCode } = await createIncident();
      await transition(_id, 'Investigating').expect(200);
      await api.post(`/api/incidents/${_id}/notes`).send({ author: 'Marcus', note }).expect(201);
      await transition(_id, 'Mitigated').expect(200);
      await transition(_id, 'Resolved', { rootCause: 'Expired TLS certificate' }).expect(200);
      return { _id, incidentCode };
    }

    it('returns Markdown containing the incident code, root cause and timeline', async () => {
      const { _id, incidentCode } = await resolvedIncident();
      const res = await api.get(`/api/incidents/${_id}/postmortem`).expect(200);

      assert.match(res.headers['content-type'], /^text\/markdown/);
      assert.equal(
        res.headers['content-disposition'],
        `attachment; filename="${incidentCode}-postmortem.md"`,
      );
      assert.ok(res.text.startsWith(`# Post-mortem: ${incidentCode} - Logins returning 500`));
      assert.match(res.text, /## Root cause\n\nExpired TLS certificate\n/);

      const timeline = res.text.split('## Timeline')[1].split('## Follow-up')[0];
      for (const expected of [
        'INCIDENT_CREATED',
        'Open -> Investigating',
        'Error spike matches the deploy',
        'Investigating -> Mitigated',
        'Mitigated -> Resolved',
      ]) {
        assert.ok(timeline.includes(expected), `timeline is missing: ${expected}`);
      }
    });

    it('returns 409 for an incident that is not resolved', async () => {
      const { _id } = await createIncident();
      assertError(await api.get(`/api/incidents/${_id}/postmortem`), 409, 'INCIDENT_NOT_RESOLVED');
    });

    it('returns 404 for an unknown incident', async () => {
      const res = await api.get('/api/incidents/0123456789abcdef01234567/postmortem');
      assertError(res, 404, 'INCIDENT_NOT_FOUND');
    });

    for (const [label, note, escaped] of [
      ['a pipe', 'ran ps | head', 'ran ps \\| head'],
      ['a backslash before a pipe', 'ran grep "a\\|b"', 'ran grep "a\\\\\\|b"'],
    ]) {
      it(`keeps the timeline table intact when a note contains ${label}`, async () => {
        const { _id } = await resolvedIncident(note);
        const res = await api.get(`/api/incidents/${_id}/postmortem`).expect(200);

        const row = res.text.split('\n').find((line) => line.includes('NOTE_ADDED'));
        assert.ok(row.endsWith(`| ${escaped} |`), `unexpected row: ${row}`);
      });
    }
  });

  describe('malformed requests', () => {
    it('a malformed percent-encoding in the path returns 400, not 500', async () => {
      assertError(await api.get('/api/incidents/%E0%A4%A'), 400, 'VALIDATION_ERROR');
    });

    it('an unsupported body charset returns 400, not 500', async () => {
      const res = await api
        .post('/api/incidents')
        .set('Content-Type', 'application/json; charset=klingon')
        .send('{}');
      assertError(res, 400, 'VALIDATION_ERROR');
    });
  });
});
