import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import request from 'supertest';

import { createTestApp } from './create-test-app.js';

describe('API', () => {
  it('reports health', async () => {
    const res = await request(createTestApp()).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { data: { status: 'ok' } });
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await request(createTestApp()).get('/api/v1/missing');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  it('rejects malformed JSON as a client error', async () => {
    const res = await request(createTestApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_BODY');
  });

  it('limits each person without blocking others on the same network', async () => {
    const app = createTestApp();
    const get = (id: string) =>
      request(app).get('/api/v1/users/me').set('Authorization', `Bearer token-${id}`);

    for (let i = 0; i < 120; i++) assert.equal((await get('anna')).status, 404);
    const blocked = await get('anna');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.equal((await get('ben')).status, 404);
  });
});
