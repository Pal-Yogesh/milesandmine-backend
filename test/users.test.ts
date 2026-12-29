import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import request from 'supertest';

import { isOldEnough } from '../src/modules/users/age.js';
import { createTestApp } from './create-test-app.js';

const ME = '/api/v1/users/me';
const ANNA = 'Bearer token-anna';

describe('isOldEnough', () => {
  const today = new Date('2026-06-15T12:00:00Z');

  it('accepts someone on their 18th birthday', () => {
    assert.equal(isOldEnough('2008-06-15', today), true);
  });

  it('rejects someone the day before their 18th birthday', () => {
    assert.equal(isOldEnough('2008-06-16', today), false);
  });

  it('treats a leap-day birthday as 1 March in other years', () => {
    assert.equal(isOldEnough('2008-02-29', new Date('2026-02-28T12:00:00Z')), false);
    assert.equal(isOldEnough('2008-02-29', new Date('2026-03-01T12:00:00Z')), true);
  });
});

describe('/users/me', () => {
  it('requires a valid token', async () => {
    const app = createTestApp();
    assert.equal((await request(app).get(ME)).status, 401);
    assert.equal((await request(app).get(ME).set('Authorization', 'Bearer nope')).status, 401);
  });

  it('creates a profile without storing the date of birth', async () => {
    const app = createTestApp();
    const missing = await request(app).get(ME).set('Authorization', ANNA);
    assert.equal(missing.body.error.code, 'PROFILE_NOT_FOUND');

    const created = await request(app)
      .put(ME)
      .set('Authorization', ANNA)
      .send({ dateOfBirth: '1995-04-02' });
    assert.equal(created.status, 200);

    const saved = await request(app).get(ME).set('Authorization', ANNA);
    assert.deepEqual(saved.body, created.body);
    assert.deepEqual(Object.keys(saved.body.data).sort(), [
      'adultConfirmedAt',
      'displayName',
      'focus',
      'id',
      'isAdult',
    ]);
  });

  it('rejects minors and saves nothing', async () => {
    const app = createTestApp();
    const dateOfBirth = `${new Date().getUTCFullYear() - 10}-01-01`;
    const res = await request(app).put(ME).set('Authorization', ANNA).send({ dateOfBirth });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'UNDERAGE');
    assert.equal((await request(app).get(ME).set('Authorization', ANNA)).status, 404);
  });

  it('rejects impossible dates', async () => {
    const res = await request(createTestApp())
      .put(ME)
      .set('Authorization', ANNA)
      .send({ dateOfBirth: '1995-02-31' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_FAILED');
  });

  it('saves the focus and lets it be changed', async () => {
    const app = createTestApp();
    const patch = (focus: string) =>
      request(app).patch(ME).set('Authorization', ANNA).send({ focus });

    assert.equal((await patch('couple')).status, 404);

    await request(app).put(ME).set('Authorization', ANNA).send({ dateOfBirth: '1995-04-02' });
    assert.equal((await patch('couple')).body.data.focus, 'couple');
    assert.equal((await patch('breakup')).body.data.focus, 'breakup');
    assert.equal((await patch('dating')).status, 400);

    const saved = await request(app).get(ME).set('Authorization', ANNA);
    assert.equal(saved.body.data.focus, 'breakup');
  });

  it('trims the display name and rejects bad ones', async () => {
    const app = createTestApp();
    const patch = (body: object) => request(app).patch(ME).set('Authorization', ANNA).send(body);
    await request(app).put(ME).set('Authorization', ANNA).send({ dateOfBirth: '1995-04-02' });

    assert.equal((await patch({ displayName: '  अन्ना 💛 ' })).body.data.displayName, 'अन्ना 💛');
    for (const displayName of ['   ', 'x'.repeat(41), 'a\nb']) {
      assert.equal((await patch({ displayName })).status, 400);
    }
    assert.equal((await patch({})).status, 400);
  });
});
