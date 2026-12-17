import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePriceDecision } from '../server/price-review-validation.js';

const validPrice = {
  source_name: 'Official manufacturer price list',
  source_url: 'https://example.com/prices',
  valid_from: '2026-12-01',
  valid_until: '2026-12-31'
};

test('accepts a verified HTTPS source with a valid date range and reason', () => {
  assert.equal(validatePriceDecision(validPrice, 'verify', 'Checked exact model and Patna price').error, undefined);
});

test('rejects insecure or credential-bearing source URLs', () => {
  assert.match(validatePriceDecision({ ...validPrice, source_url: 'http://example.com' }, 'verify', 'Checked official price list').error, /HTTPS/);
  assert.match(validatePriceDecision({ ...validPrice, source_url: 'https://user:pass@example.com' }, 'verify', 'Checked official price list').error, /HTTPS/);
});

test('rejects missing source name and malformed validity dates', () => {
  assert.match(validatePriceDecision({ ...validPrice, source_name: '' }, 'verify', 'Checked official price list').error, /source name/);
  assert.match(validatePriceDecision({ ...validPrice, valid_from: '2026-02-30' }, 'verify', 'Checked official price list').error, /validity dates/);
  assert.match(validatePriceDecision({ ...validPrice, valid_until: '2026-11-30' }, 'verify', 'Checked official price list').error, /validity dates/);
});

test('requires a meaningful reason for both verify and reject decisions', () => {
  assert.match(validatePriceDecision(validPrice, 'verify', 'short').error, /10 and 500/);
  assert.equal(validatePriceDecision(null, 'reject', 'Source does not match this exact vehicle').error, undefined);
  assert.match(validatePriceDecision(null, 'reject', '').error, /10 and 500/);
});

test('rejects non-string and malformed source URLs', () => {
  assert.match(validatePriceDecision({ ...validPrice, source_url: null }, 'verify', 'Checked official price list').error, /HTTPS/);
  assert.match(validatePriceDecision({ ...validPrice, source_url: 'https://' }, 'verify', 'Checked official price list').error, /HTTPS/);
  assert.match(validatePriceDecision({ ...validPrice, source_url: '   ' }, 'verify', 'Checked official price list').error, /HTTPS/);
});

test('rejects unsupported decisions and reasons longer than the audit limit', () => {
  assert.match(validatePriceDecision(validPrice, 'publish', 'Checked official price list').error, /Unsupported/);
  assert.match(validatePriceDecision(validPrice, 'verify', 'x'.repeat(501)).error, /10 and 500/);
});
