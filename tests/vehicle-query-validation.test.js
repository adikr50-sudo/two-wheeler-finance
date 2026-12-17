import test from 'node:test';
import assert from 'node:assert/strict';
import { validateVehicleQuery } from '../server/vehicle-query-validation.js';

test('vehicle query defaults to new condition', () => {
  assert.deepEqual(validateVehicleQuery({}).value, {
    condition: 'new',
    category: undefined,
    search: undefined,
    state: undefined,
    city: undefined
  });
});

test('vehicle query trims filters and normalizes category', () => {
  assert.deepEqual(validateVehicleQuery({
    condition: 'used', category: '  CAR ', search: '  Punch  ',
    state: ' Bihar ', city: ' Patna '
  }).value, {
    condition: 'used', category: 'car', search: 'Punch', state: 'Bihar', city: 'Patna'
  });
});

test('vehicle query rejects invalid conditions and non-string filters', () => {
  assert.match(validateVehicleQuery({ condition: 'all' }).error, /condition/i);
  assert.match(validateVehicleQuery({ search: ['bike'] }).error, /search/i);
  assert.match(validateVehicleQuery({ city: { name: 'Patna' } }).error, /city/i);
});

test('vehicle query rejects oversized/control-character filters and unknown keys', () => {
  assert.match(validateVehicleQuery({ search: 'x'.repeat(81) }).error, /search/i);
  assert.match(validateVehicleQuery({ state: 'Bihar\\n' }).error, /state/i);
  assert.match(validateVehicleQuery({ limit: '1000' }).error, /Unsupported/i);
});

test('vehicle query rejects malformed query containers', () => {
  assert.match(validateVehicleQuery(null).error, /filters/i);
  assert.match(validateVehicleQuery([]).error, /filters/i);
});
