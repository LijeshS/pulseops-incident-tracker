/**
 * Idempotent seed: every record has a fixed _id and is inserted only if that _id is absent.
 * Nothing is deleted or overwritten, so it is safe to re-run next to your own data.
 */
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Incident from '../src/models/Incident.js';
import Runbook from '../src/models/Runbook.js';

const rbId = (n) => `5eed000000000000000000a${n}`;
const incId = (n) => `5eed000000000000000000b${n}`;
const steps = (list) =>
  list.map(([instruction, commandHint], i) => ({ stepOrder: i + 1, instruction, commandHint }));

const runbooks = [
  {
    _id: rbId(1),
    title: 'Auth service: elevated login failures',
    service: 'auth-service',
    severityDefault: 'SEV-2',
    steps: steps([
      ['Check 5xx and 401 rates on the auth dashboard', 'kubectl logs deploy/auth-service -n prod --since=15m'],
      ['Verify the JWKS endpoint is serving current keys', 'curl -s https://auth.internal/.well-known/jwks.json'],
      ['Compare the incident start with recent deploys', 'kubectl rollout history deploy/auth-service -n prod'],
      ['Roll back if the failures correlate with a deploy', 'kubectl rollout undo deploy/auth-service -n prod'],
      ['Confirm login success rate has returned to baseline', ''],
    ]),
  },
  {
    _id: rbId(2),
    title: 'Postgres primary: connection saturation',
    service: 'postgres-primary',
    severityDefault: 'SEV-1',
    steps: steps([
      ['Check active connections against max_connections', 'SELECT state, count(*) FROM pg_stat_activity GROUP BY state;'],
      ['Identify long-running queries and idle transactions', "SELECT pid, now() - xact_start AS age, query FROM pg_stat_activity WHERE state <> 'idle' ORDER BY age DESC NULLS LAST;"],
      ['Terminate confirmed offending sessions', 'SELECT pg_terminate_backend(<pid>);'],
      ['Check replication lag before considering failover', 'SELECT client_addr, replay_lag FROM pg_stat_replication;'],
    ]),
  },
  {
    _id: rbId(3),
    title: 'API gateway: upstream timeouts',
    service: 'api-gateway',
    severityDefault: 'SEV-3',
    steps: steps([
      ['Identify which upstreams are returning 504', 'kubectl logs deploy/api-gateway -n prod | grep " 504 "'],
      ['Check health of the affected upstream pods', 'kubectl get pods -n prod -o wide'],
      ['Scale the gateway if CPU or connections are saturated', 'kubectl scale deploy/api-gateway -n prod --replicas=8'],
      ['Verify p99 latency is back within the SLO', ''],
    ]),
  },
];

const now = Date.now();
const ago = (minutes) => new Date(now - minutes * 60_000);

function incident(n, rb, spec) {
  const { title, severity, commander, status, opened, done, investigating, mitigated, resolved, rootCause } = spec;
  const event = (action, minutesAgo, note = '') => ({ action, note, author: commander, timestamp: ago(minutesAgo) });
  const timeline = [event('INCIDENT_CREATED', opened), event('RUNBOOK_ATTACHED', opened, rb.title)];
  if (investigating) timeline.push(event('STATUS_CHANGED', investigating, 'Open -> Investigating'));

  const checklistProgress = rb.steps.map((step, i) => {
    const completed = i < done;
    const at = investigating - (i + 1);
    if (completed) timeline.push(event('STEP_COMPLETED', at, `Step ${step.stepOrder}`));
    return { ...step, completed, completedAt: completed ? ago(at) : null };
  });

  if (mitigated) timeline.push(event('STATUS_CHANGED', mitigated, 'Investigating -> Mitigated'));
  if (resolved) timeline.push(event('STATUS_CHANGED', resolved, 'Mitigated -> Resolved'));
  timeline.sort((a, b) => a.timestamp - b.timestamp);

  return {
    _id: incId(n),
    title, severity, commander, status, checklistProgress, timeline,
    service: rb.service,
    runbookId: rb._id,
    rootCause: rootCause ?? null,
    mitigatedAt: mitigated ? ago(mitigated) : null,
    resolvedAt: resolved ? ago(resolved) : null,
    createdAt: ago(opened),
  };
}

const [auth, pg, gateway] = runbooks;
// Listed oldest first, so incident codes increase with creation time.
const incidents = [
  incident(1, pg, {
    title: 'Primary database rejecting new connections', severity: 'SEV-1', commander: 'Priya Nair',
    status: 'Resolved', opened: 7200, investigating: 7190, mitigated: 7140, resolved: 7065, done: 4,
    rootCause: 'A reporting job leaked idle-in-transaction sessions until max_connections was reached. Added idle_in_transaction_session_timeout.',
  }),
  incident(2, auth, {
    title: 'SSO logins failing after key rotation', severity: 'SEV-2', commander: 'Marcus Chen',
    status: 'Resolved', opened: 4320, investigating: 4312, mitigated: 4285, resolved: 4230, done: 5,
    rootCause: 'Auth pods cached the JWKS for 24h and did not refetch on an unknown kid. Enabled refetch on cache miss.',
  }),
  incident(3, gateway, {
    title: 'Intermittent 504s on /checkout', severity: 'SEV-2', commander: 'Sofia Alvarez',
    status: 'Mitigated', opened: 300, investigating: 292, mitigated: 240, done: 3,
  }),
  incident(4, auth, {
    title: 'Password reset emails delayed', severity: 'SEV-3', commander: 'Daniel Okafor',
    status: 'Investigating', opened: 95, investigating: 85, done: 2,
  }),
  incident(5, pg, {
    title: 'Replication lag above 60s on primary', severity: 'SEV-1', commander: 'Aisha Rahman',
    status: 'Investigating', opened: 42, investigating: 36, done: 1,
  }),
  incident(6, gateway, {
    title: 'Elevated p99 latency in ap-south-1', severity: 'SEV-4', commander: 'Tom Becker',
    status: 'Open', opened: 12, done: 0,
  }),
];

async function insertMissing(Model, docs, label) {
  let created = 0;
  for (const doc of docs) {
    if (await Model.exists({ _id: doc._id })) continue;
    await Model.create(doc);
    created += 1;
  }
  console.log(`[seed] ${label}: ${created} created, ${docs.length - created} already present`);
}

if (env.nodeEnv === 'production') {
  console.error('[seed] refusing to seed sample data with NODE_ENV=production');
  process.exit(1);
}

try {
  await connectDB();
  await Promise.all([Runbook.init(), Incident.init()]);
  await insertMissing(Runbook, runbooks, 'runbooks');
  await insertMissing(Incident, incidents, 'incidents');
} catch (err) {
  console.error(`[seed] failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
