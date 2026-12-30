import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';

import request from 'supertest';

import type { Push } from '../src/lib/send-push.js';
import { createCareNotesService } from '../src/modules/care-notes/care-notes.service.js';
import { createPairingService } from '../src/modules/pairing/pairing.service.js';
import { createTestApp } from './create-test-app.js';
import { createMemoryStores } from './memory-stores.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const PATH = '/couple/care-notes';

let call: (id: string, method: Method, path: string, body?: object) => request.Test;
let pushes: Push[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const share = (from: string, text = 'Please be gentle today.', id: string = randomUUID()) =>
  call(from, 'post', PATH, { id, text, gesture: 'hug', hours: 3 });

beforeEach(async () => {
  pushes = [];
  const app = createTestApp(async (_tokens, push) => {
    pushes.push(push);
    return [];
  });
  call = (id, method, path, body) =>
    request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer token-${id}`).send(body);

  for (const id of ['anna', 'ben', 'cara']) {
    await call(id, 'put', '/users/me', { dateOfBirth: '1995-04-02' });
    await call(id, 'patch', '/users/me', { displayName: id });
  }
  const { code } = (await call('anna', 'post', '/pairing/invite')).body.data;
  await call('ben', 'post', '/pairing/invite/join', { code });
  await call('anna', 'post', '/pairing/invite/confirm', { code });
  await call('ben', 'put', '/notifications/device', { token: 'ben-phone' });
});

describe('care notes', () => {
  it('shows the partner only the approved note, and tells the owner it was seen', async () => {
    const { id } = (await share('anna')).body.data;
    const { mine, theirs } = (await call('ben', 'get', PATH)).body.data;

    assert.equal(mine, null);
    assert.equal(theirs.text, 'Please be gentle today.');
    assert.deepEqual(
      Object.keys(theirs).sort(),
      ['createdAt', 'expiresAt', 'gesture', 'id', 'seenAt', 'text'],
    );
    assert.equal((await call('cara', 'get', PATH)).status, 409);

    await call('anna', 'post', `${PATH}/${id}/seen`);
    assert.equal((await call('anna', 'get', PATH)).body.data.mine.seenAt, null);
    await call('ben', 'post', `${PATH}/${id}/seen`);
    assert.ok((await call('anna', 'get', PATH)).body.data.mine.seenAt);
  });

  it('can be taken back by its owner only, and a late retry does not bring it back', async () => {
    const id = randomUUID();
    await share('anna', 'Once', id);
    await call('ben', 'post', `${PATH}/${id}/revoke`);
    assert.equal((await call('ben', 'get', PATH)).body.data.theirs.text, 'Once');

    await call('anna', 'post', `${PATH}/${id}/revoke`);
    assert.equal((await call('ben', 'get', PATH)).body.data.theirs, null);
    assert.equal((await share('anna', 'Once', id)).status, 409);
    assert.equal((await call('ben', 'get', PATH)).body.data.theirs, null);
  });

  it('shares and notifies once when repeated, and a new note replaces the old one', async () => {
    const id = randomUUID();
    const statuses = [(await share('anna', 'One', id)).status, (await share('anna', 'One', id)).status];
    await settle();
    assert.deepEqual(statuses, [201, 200]);
    assert.deepEqual(pushes, [{ title: 'Miles & Mine', body: 'New note from anna', url: '/' }]);

    await call('ben', 'patch', '/notifications/settings', { careNotes: false });
    await share('anna', 'Two');
    await settle();
    assert.equal(pushes.length, 1);
    assert.equal((await call('ben', 'get', PATH)).body.data.theirs.text, 'Two');
  });

  it('rejects empty, long and endless notes', async () => {
    for (const body of [
      { text: ' ', hours: 3 },
      { text: 'x'.repeat(201), hours: 3 },
      { text: 'Hello', hours: 1000 },
      { text: 'Hello', hours: 3, gesture: 'money' },
    ]) {
      assert.equal((await call('anna', 'post', PATH, { id: randomUUID(), ...body })).status, 400);
    }
  });

  it('is gone for both after leaving the shared space', async () => {
    await share('anna');
    await call('ben', 'delete', '/pairing');
    assert.equal((await call('ben', 'get', PATH)).status, 409);
    assert.equal((await call('anna', 'get', PATH)).status, 409);
  });

  it('disappears when its time is over', async () => {
    const { users, pairing, documents } = createMemoryStores();
    const birthday = { dateOfBirth: '1995-04-02', focus: null, createdAt: '2026-01-01T00:00:00Z' };
    for (const id of ['anna', 'ben']) {
      await users.createIfMissing({ ...birthday, id, displayName: id } as never);
    }
    const pairs = createPairingService(pairing);
    await pairs.createInvite('anna');
    const state = await pairs.getState('anna');
    assert.ok(state.status === 'inviting');
    await pairs.joinInvite('ben', state.code);
    await pairs.confirmInvite('anna', state.code);

    let time = new Date('2026-06-15T18:00:00Z');
    const service = createCareNotesService(documents, () => time);
    await service.share('anna', { id: randomUUID(), text: 'Soon gone', gesture: null, hours: 3 });

    time = new Date('2026-06-15T20:59:59Z');
    assert.equal((await service.get('ben')).theirs?.text, 'Soon gone');
    time = new Date('2026-06-15T21:00:00Z');
    assert.deepEqual(await service.get('ben'), { mine: null, theirs: null });
    assert.deepEqual(await service.get('anna'), { mine: null, theirs: null });
  });
});
