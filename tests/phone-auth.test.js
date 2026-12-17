import test from 'node:test';
import assert from 'node:assert/strict';
import { requirePhoneAuth, requireAdminAuth } from '../server/phone-auth.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('rejects requests without a bearer token before touching Firebase', async () => {
  const req = { get: () => undefined };
  const res = responseRecorder();
  let continued = false;
  await requirePhoneAuth(req, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
  assert.match(res.body.error, /Phone verification is required/);
});

test('rejects malformed authorization headers', async () => {
  const req = { get: () => 'Basic dGVzdA==' };
  const res = responseRecorder();
  let continued = false;
  await requirePhoneAuth(req, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
});


test('admin API rejects requests without an administrator bearer token', async () => {
  const req = { get: () => undefined };
  const res = responseRecorder();
  let continued = false;
  await requireAdminAuth(req, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
  assert.match(res.body.error, /Administrator sign-in is required/);
});

test('admin API rejects non-bearer authorization headers', async () => {
  const req = { get: () => 'Basic dGVzdA==' };
  const res = responseRecorder();
  let continued = false;
  await requireAdminAuth(req, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
});
