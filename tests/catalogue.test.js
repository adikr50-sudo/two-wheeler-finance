import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalogueRows } from '../src/catalogue.js';

const samples = [{ id: 'sample-1', price: 78000 }];
const live = [{ id: 'live-1', price: 91000 }];

test('uses verified live rows when the API returns listings', () => {
  assert.deepEqual(getCatalogueRows({ liveVehicles: live, condition: 'new', status: 'live', sampleVehicles: samples }), live);
});

test('does not substitute sample prices when a live API returns no verified records', () => {
  assert.deepEqual(getCatalogueRows({ liveVehicles: [], condition: 'new', status: 'empty', sampleVehicles: samples }), []);
});

test('does not substitute sample prices while live listings are loading', () => {
  assert.deepEqual(getCatalogueRows({ liveVehicles: [], condition: 'new', status: 'loading', sampleVehicles: samples }), []);
});

test('shows clearly labelled new demo samples only when API is not configured or offline', () => {
  assert.deepEqual(getCatalogueRows({ liveVehicles: [], condition: 'new', status: 'demo', sampleVehicles: samples }), samples);
  assert.deepEqual(getCatalogueRows({ liveVehicles: [], condition: 'new', status: 'offline', sampleVehicles: samples }), samples);
});

test('never fabricates used vehicle samples', () => {
  assert.deepEqual(getCatalogueRows({ liveVehicles: [], condition: 'used', status: 'demo', sampleVehicles: samples }), []);
});
