import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImportRows, validateNormalizedImportRecord } from './admin-import-validation.js';

test('showroom import accepts sourced dealer records as pending-review candidates', () => {
  const result = validateNormalizedImportRecord('showroom', {
    name: 'Example Royal Enfield Dealer',
    address: 'Main Road',
    city: 'Ranchi',
    state: 'Jharkhand',
    pincode: '834001',
    source_name: 'Royal Enfield dealer locator',
    source_url: 'https://dealers.royalenfield.com/',
    brand_names: ['Royal Enfield']
  });
  assert.equal(result.error, undefined);
});

test('showroom import rejects malformed PIN codes and non-HTTPS sources', () => {
  const base = {
    name: 'Example Dealer',
    address: 'Main Road',
    city: 'Ranchi',
    state: 'Jharkhand',
    source_name: 'Dealer locator',
    source_url: 'https://example.com/dealers'
  };
  assert.match(validateNormalizedImportRecord('showroom', { ...base, pincode: '83400' }).error, /PIN code/);
  assert.match(validateNormalizedImportRecord('showroom', { ...base, source_url: 'http://example.com' }).error, /HTTPS/);
});

test('bulk import accepts showroom entity rows', () => {
  const result = validateImportRows([{
    entityType: 'showroom',
    rawRecord: { name: 'Example Dealer', address: 'Main Road', city: 'Ranchi', state: 'Jharkhand', source_name: 'Dealer locator', source_url: 'https://example.com' }
  }]);
  assert.equal(result.error, undefined);
  assert.equal(result.value[0].entityType, 'showroom');
});
