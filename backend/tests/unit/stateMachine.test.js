import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { STATUSES } from '../../src/domain/constants.js';
import { assertTransition } from '../../src/domain/stateMachine.js';

const legal = new Set([
  'Open>Investigating',
  'Investigating>Mitigated',
  'Investigating>Resolved',
  'Mitigated>Resolved',
  'Mitigated>Investigating',
  'Resolved>Investigating',
]);
const input = { note: 'regressed', rootCause: 'bad deploy' };
const at = (status, rootCause = null) => ({ status, rootCause, incidentCode: 'INC-1001' });

describe('state machine', () => {
  for (const from of STATUSES) {
    for (const to of STATUSES) {
      const ok = legal.has(`${from}>${to}`);
      it(`${from} -> ${to} is ${ok ? 'allowed' : 'a 409'}`, () => {
        const run = () => assertTransition(at(from), to, input);
        if (ok) assert.doesNotThrow(run);
        else assert.throws(run, { status: 409, code: 'INVALID_STATE_TRANSITION' });
      });
    }
  }

  for (const rootCause of [undefined, '', '   ']) {
    it(`resolving with rootCause ${JSON.stringify(rootCause)} is a 400`, () => {
      assert.throws(() => assertTransition(at('Mitigated'), 'Resolved', { rootCause }), {
        status: 400, code: 'ROOT_CAUSE_REQUIRED',
      });
    });
  }

  it('a stored rootCause satisfies the guardrail', () => {
    assert.doesNotThrow(() => assertTransition(at('Mitigated', 'known'), 'Resolved'));
  });

  for (const note of [undefined, '', '   ']) {
    it(`reopening with note ${JSON.stringify(note)} is a 400`, () => {
      assert.throws(() => assertTransition(at('Resolved'), 'Investigating', { note }), {
        status: 400, code: 'REGRESSION_NOTE_REQUIRED',
      });
    });
  }
});
