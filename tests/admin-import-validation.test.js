import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImportBatch, validateImportRows, validateImportReview, validateNormalizedImportRecord } from '../server/admin-import-validation.js';

test('accepts a named source with an HTTPS provenance URL', () => {
  const result = validateImportBatch({ sourceName: 'Manufacturer catalogue ', sourceUrl: 'https://example.com/models', sourceLicense: 'Authorized', notes: '2026 catalogue' });
  assert.equal(result.error, undefined);
  assert.equal(result.value.sourceName, 'Manufacturer catalogue');
  assert.equal(result.value.sourceUrl, 'https://example.com/models');
});

test('rejects missing source identity and non-HTTPS source URLs', () => {
  assert.match(validateImportBatch({ sourceName: 'x', sourceUrl: 'https://example.com' }).error, /source name/);
  assert.match(validateImportBatch({ sourceName: 'Dealer list', sourceUrl: 'http://example.com' }).error, /HTTPS/);
  assert.match(validateImportBatch({ sourceName: 'Dealer list', sourceUrl: 'javascript:alert(1)' }).error, /HTTPS/);
});

test('accepts supported import row types with object payloads', () => {
  const result = validateImportRows([{ entityType: 'variant', rawRecord: { brand: 'Example', model: 'Road 125' } }]);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.value, [{ entityType: 'variant', rawRecord: { brand: 'Example', model: 'Road 125' } }]);
});

test('rejects empty, oversized and unsupported import batches', () => {
  assert.match(validateImportRows([]).error, /between 1 and 500/);
  assert.match(validateImportRows(Array.from({ length: 501 }, () => ({ entityType: 'brand', rawRecord: {} }))).error, /between 1 and 500/);
  assert.match(validateImportRows([{ entityType: 'unknown', rawRecord: {} }]).error, /supported entityType/);
  assert.match(validateImportRows([{ entityType: 'brand', rawRecord: [] }]).error, /rawRecord object/);
});

test('rejects import rows larger than 20 KB', () => {
  const result = validateImportRows([{ entityType: 'model', rawRecord: { description: 'x'.repeat(20001) } }]);
  assert.match(result.error, /20 KB/);
});

test('requires a normalized record and zero validation errors before marking a row validated', () => {
  assert.match(validateImportReview({ status: 'validated' }).error, /normalized record/);
  assert.match(validateImportReview({ status: 'validated', normalizedRecord: { model: 'X' }, validationErrors: ['missing brand'] }).error, /validation errors/);
  assert.equal(validateImportReview({ status: 'validated', normalizedRecord: { model: 'X' }, validationErrors: [] }).error, undefined);
});

test('rejects malformed review decisions and oversized validation messages', () => {
  assert.match(validateImportReview({ status: 'published' }).error, /Invalid review decision/);
  assert.match(validateImportReview({ status: 'validated', normalizedRecord: [], validationErrors: [] }).error, /object/);
  assert.match(validateImportReview({ status: 'validated', normalizedRecord: {}, validationErrors: ['x'.repeat(501)] }).error, /500 characters/);
});

test('validates normalized model records against required catalogue fields', () => {
  assert.match(validateNormalizedImportRecord('model', { brand: 'Honda', model: 'Activa' }).error, /category/);
  assert.equal(validateNormalizedImportRecord('model', { brand: 'Honda', model: 'Activa', category: 'scooter' }).error, undefined);
});

test('requires provenance and safe pending prices for imported price records', () => {
  const record = { brand: 'Honda', model: 'Activa', variant: 'STD', state_code: 'IN-BR', city_name: 'Patna', condition: 'new', source_name: 'Manufacturer', source_url: 'https://example.com/price', valid_from: '2026-01-01', ex_showroom_price: 90000, verified_status: 'pending' };
  assert.equal(validateNormalizedImportRecord('price', record).error, undefined);
  assert.match(validateNormalizedImportRecord('price', { ...record, source_url: 'http://example.com' }).error, /HTTPS/);
  assert.match(validateNormalizedImportRecord('price', { ...record, verified_status: 'verified' }).error, /pending/);
  assert.match(validateNormalizedImportRecord('price', { ...record, insurance: -1 }).error, /non-negative/);
  assert.match(validateNormalizedImportRecord('price', { ...record, ex_showroom_price: undefined }).error, /ex_showroom_price/);
  assert.match(validateNormalizedImportRecord('price', { ...record, valid_from: '2026-02-30' }).error, /real date/);
  assert.match(validateNormalizedImportRecord('price', { ...record, valid_until: '2025-12-31' }).error, /on or after/);
});

test('requires HTTPS source and image URLs for imported gallery images', () => {
  const record = { brand: 'Honda', model: 'Activa', image_url: 'https://cdn.example.com/activa.jpg', source_name: 'Manufacturer', source_url: 'https://example.com/activa' };
  assert.equal(validateNormalizedImportRecord('image', record).error, undefined);
  assert.match(validateNormalizedImportRecord('image', { ...record, image_url: 'http://cdn.example.com/activa.jpg' }).error, /Image URL/);
  assert.match(validateNormalizedImportRecord('image', { ...record, image_url: 'https://user:pass@cdn.example.com/activa.jpg' }).error, /Image URL/);
});


test('rejects invalid optional variant specifications before publication', () => {
  const record = { brand: 'Honda', model: 'Activa', variant: 'STD', model_year: 2026 };
  assert.equal(validateNormalizedImportRecord('variant', record).error, undefined);
  assert.match(validateNormalizedImportRecord('variant', { ...record, engine_cc: -1 }).error, /non-negative/);
  assert.match(validateNormalizedImportRecord('variant', { ...record, seating_capacity: 'many' }).error, /non-negative/);
  assert.match(validateNormalizedImportRecord('variant', { ...record, transmission: 'x'.repeat(41) }).error, /40 characters/);
});

test('rejects unsafe gallery ordering and oversized angle labels', () => {
  const record = { brand: 'Honda', model: 'Activa', image_url: 'https://cdn.example.com/activa.jpg', source_name: 'Manufacturer', source_url: 'https://example.com/activa' };
  assert.equal(validateNormalizedImportRecord('image', { ...record, sort_order: 2 }).error, undefined);
  assert.match(validateNormalizedImportRecord('image', { ...record, sort_order: -1 }).error, /non-negative integer/);
  assert.match(validateNormalizedImportRecord('image', { ...record, angle_label: 'x'.repeat(61) }).error, /60 characters/);
});


test('requires whole-number seat capacity and odometer readings', () => {
  const variant = { brand: 'Honda', model: 'Activa', variant: 'STD', seating_capacity: 2 };
  assert.equal(validateNormalizedImportRecord('variant', variant).error, undefined);
  assert.match(validateNormalizedImportRecord('variant', { ...variant, seating_capacity: 2.5 }).error, /non-negative number/);
  const price = { brand: 'Honda', model: 'Activa', variant: 'STD', state_code: 'IN-BR', city_name: 'Patna', condition: 'used', source_name: 'Dealer', source_url: 'https://example.com/used', valid_from: '2026-01-01', ex_showroom_price: 50000, odometer_km: 12000 };
  assert.equal(validateNormalizedImportRecord('price', price).error, undefined);
  assert.match(validateNormalizedImportRecord('price', { ...price, odometer_km: 12000.5 }).error, /non-negative number/);
});
