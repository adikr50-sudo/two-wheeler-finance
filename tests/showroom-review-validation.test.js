import test from 'node:test';
import assert from 'node:assert/strict';
import { validateShowroomDecision } from '../server/showroom-review-validation.js';

test('accepts a valid showroom verification decision', () => {
  assert.deepEqual(validateShowroomDecision({ decision: 'verify', reviewReason: 'Checked business identity and address.' }).value, {
    decision: 'verify', reviewReason: 'Checked business identity and address.'
  });
});

test('accepts a valid showroom rejection decision', () => {
  assert.equal(validateShowroomDecision({ decision: 'reject', reviewReason: 'Source could not confirm this dealer.' }).error, undefined);
});

test('rejects invalid decisions and missing or oversized reasons', () => {
  assert.match(validateShowroomDecision({ decision: 'publish', reviewReason: 'Some reason here' }).error, /verify or reject/);
  assert.match(validateShowroomDecision({ decision: 'verify', reviewReason: 'short' }).error, /10 and 500/);
  assert.match(validateShowroomDecision({ decision: 'reject', reviewReason: 'x'.repeat(501) }).error, /10 and 500/);
  assert.match(validateShowroomDecision(null).error, /verify or reject/);
});
