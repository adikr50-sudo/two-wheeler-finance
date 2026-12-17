import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImportBatch, validateImportRows, validateImportReview } from '../server/admin-import-validation.js';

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
