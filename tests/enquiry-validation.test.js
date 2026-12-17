import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnquiry } from '../server/enquiry-validation.js';

const check = body => validateEnquiry(body, '+919876543210');

const valid = {
  customerName: '  Amit Kumar ',
  phone: '9876543210',
  consent: true,
  consentVersion: '2026-12-v1',
  requestedLoanAmount: '125000'
};

test('normalizes a valid enquiry before database insertion', () => {
  const result = validateEnquiry(valid);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, {
    customerName: 'Amit Kumar',
    phoneE164: '+919876543210',
    variantId: null,
    priceRecordId: null,
    locationId: null,
    requestedLoanAmount: 125000,
    consentVersion: '2026-12-v1'
  });
});

test('rejects short or oversized names', () => {
  assert.equal(validateEnquiry({...valid, customerName: 'A'}).error, 'Enter a valid name');
  assert.equal(validateEnquiry({...valid, customerName: 'x'.repeat(101)}).error, 'Enter a valid name');
});

test('rejects invalid Indian mobile numbers', () => {
  for (const phone of ['1234567890', '987654321', '98765432101', '+1 234 567 890']) {
    assert.equal(validateEnquiry({...valid, phone}).error, 'Enter a valid Indian mobile number');
  }
});

test('requires explicit, versioned consent', () => {
  assert.equal(validateEnquiry({...valid, consent: false}).error, 'Explicit privacy consent is required');
  assert.equal(validateEnquiry({...valid, consentVersion: ''}).error, 'Explicit privacy consent is required');
  assert.equal(validateEnquiry({...valid, consentVersion: 'v'.repeat(41)}).error, 'Explicit privacy consent is required');
});

test('rejects malformed database references', () => {
  assert.equal(validateEnquiry({...valid, variantId: 'not-a-uuid'}).error, 'Invalid record reference');
  assert.equal(validateEnquiry({...valid, locationId: 123}).error, 'Invalid record reference');
});

test('rejects negative, non-finite and excessive loan amounts', () => {
  for (const requestedLoanAmount of [-1, 'not-a-number', 100000001]) {
    assert.equal(validateEnquiry({...valid, requestedLoanAmount}).error, 'Invalid requested amount');
  }
});

test('accepts null amount and valid UUID references', () => {
  const result = validateEnquiry({
    ...valid,
    requestedLoanAmount: null,
    variantId: '123e4567-e89b-42d3-a456-426614174000',
    priceRecordId: '123e4567-e89b-42d3-a456-426614174001',
    locationId: '123e4567-e89b-42d3-a456-426614174002'
  });
  assert.equal(result.error, undefined);
  assert.equal(result.value.requestedLoanAmount, null);
  assert.equal(result.value.variantId, '123e4567-e89b-42d3-a456-426614174000');
});

test('rejects an enquiry whose number differs from the verified identity', () => {
  assert.match(validateEnquiry(valid, '+919999999999').error, /match the verified sign-in number/);
  assert.match(validateEnquiry(valid).error, /match the verified sign-in number/);
});
