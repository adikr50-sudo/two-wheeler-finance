import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedRows } from '../server/import-publisher.js';

function createClient({ batchStatus = 'reviewing', rows = [] } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('SELECT id,status,source_name,source_url,source_license FROM vehicle_import_batches')) {
        return batchStatus ? { rowCount: 1, rows: [{ id: 'batch-1', status: batchStatus }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes('SELECT id,row_number,entity_type,normalized_record,status,validation_errors FROM vehicle_import_rows')) {
        return { rowCount: rows.length, rows };
      }
      if (sql.includes('INSERT INTO vehicle_brands')) {
        return { rowCount: 1, rows: [{ id: 'brand-1' }] };
      }
      return { rowCount: 1, rows: [] };
    }
  };
}

test('publishes only approved rows and marks them published once', async () => {
  const client = createClient({
    rows: [{
      id: 'row-1',
      row_number: 1,
      entity_type: 'brand',
      normalized_record: { name: 'Example Motors' },
      status: 'approved',
      validation_errors: []
    }]
  });
  const result = await publishApprovedRows(client, 'batch-1', 'admin-uid');
  assert.equal(result.error, undefined);
  assert.equal(result.published.length, 1);
  assert.equal(result.published[0].recordId, 'brand-1');
  assert.ok(client.calls.some(call => call.sql.includes("SET status='published'")));
  assert.ok(client.calls.some(call => call.sql.includes("SET status=CASE WHEN NOT EXISTS")));
});

test('does not publish a batch without approved rows', async () => {
  const client = createClient({
    rows: [{
      id: 'row-1',
      row_number: 1,
      entity_type: 'brand',
      normalized_record: { name: 'Example Motors' },
      status: 'pending',
      validation_errors: []
    }]
  });
  const result = await publishApprovedRows(client, 'batch-1', 'admin-uid');
  assert.match(result.error, /no approved rows/i);
  assert.equal(client.calls.some(call => call.sql.includes('INSERT INTO vehicle_brands')), false);
});

test('refuses to republish a closed batch', async () => {
  const client = createClient({ batchStatus: 'completed', rows: [] });
  const result = await publishApprovedRows(client, 'batch-1', 'admin-uid');
  assert.match(result.error, /already been closed/i);
});

test('refuses approved rows without normalized data or with validation errors', async () => {
  const missing = createClient({
    rows: [{ id: 'row-1', row_number: 1, entity_type: 'brand', normalized_record: null, status: 'approved', validation_errors: [] }]
  });
  assert.match((await publishApprovedRows(missing, 'batch-1', 'admin-uid')).error, /missing normalized data/i);
  const invalid = createClient({
    rows: [{ id: 'row-2', row_number: 2, entity_type: 'brand', normalized_record: { name: 'X' }, status: 'approved', validation_errors: ['bad source'] }]
  });
  assert.match((await publishApprovedRows(invalid, 'batch-1', 'admin-uid')).error, /validation errors/i);
});
