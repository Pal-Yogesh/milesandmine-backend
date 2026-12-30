import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';

import request from 'supertest';

import type { Push } from '../src/lib/send-push.js';
import { DEFAULT_SETTINGS } from '../src/modules/notifications/notifications.schema.js';
import { isQuiet } from '../src/modules/notifications/quiet-hours.js';
import { createTestApp } from './create-test-app.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

let call: (id: string, method: Method, path: string, body?: object) => request.Test;
let pushes: { tokens: string[]; push: Push }[];
let expiredTokens: string[];

/** Pushes are sent after the response, so let that work finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(async () => {
  pushes = [];
  expiredTokens = [];
  const app = createTestApp(async (tokens, push) => {
    pushes.push({ tokens, push });
    return expiredTokens;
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

const send = (from: string, text: string, id: string = randomUUID()) =>
  call(from, 'post', '/couple/messages', { id, text });

describe('chat', () => {
  it('saves a repeated send once and notifies once', async () => {
    const id = randomUUID();
    const first = await send('anna', ' Hello ', id);
    const second = await send('anna', 'Hello', id);
    await settle();

    assert.deepEqual([first.status, second.status], [201, 200]);
    assert.deepEqual(first.body.data, second.body.data);
    assert.equal(first.body.data.text, 'Hello');
    assert.equal(pushes.length, 1);
  });

  it('lets only the author edit and delete', async () => {
    const { id } = (await send('anna', 'Hello')).body.data;
    const path = `/couple/messages/${id}`;

    assert.equal((await call('ben', 'patch', path, { text: 'x' })).status, 403);
    assert.equal((await call('ben', 'delete', path)).status, 403);
    assert.equal((await send('ben', 'x', id)).status, 404);
    assert.equal((await call('anna', 'patch', path, { text: 'Hi' })).status, 200);
    assert.equal((await send('anna', 'x', id)).body.data.text, 'Hi');
    assert.equal((await call('anna', 'delete', path)).status, 200);
    assert.equal((await send('anna', 'x', id)).body.data.text, null);
    assert.equal((await call('anna', 'patch', path, { text: 'Back' })).status, 404);
  });

  it('keeps a sticker until the message is deleted, and rejects unknown ones', async () => {
    const post = (sticker: string, id: string = randomUUID()) =>
      call('anna', 'post', '/couple/messages', { id, text: 'A hug for you', sticker });
    const { id, sticker } = (await post('hug')).body.data;

    assert.equal(sticker, 'hug');
    assert.equal((await send('anna', 'Hello')).body.data.sticker, null);
    assert.equal((await post('unknown')).status, 400);
    await call('anna', 'delete', `/couple/messages/${id}`);
    assert.equal((await post('hug', id)).body.data.sticker, null);
  });

  it('shares a copy of a feeling and never the check-in itself', async () => {
    const feeling = { feeling: 'lonely', intensity: 4, need: 'company', note: null };
    const checkIn = { ...feeling, note: 'Only for me' };
    await call('anna', 'post', '/check-ins', checkIn);
    const post = (body: object) =>
      call('anna', 'post', '/couple/messages', { id: randomUUID(), text: 'I feel very lonely.', ...body });
    const sent = await post({ feeling });

    assert.deepEqual(sent.body.data.feeling, feeling);
    assert.ok(!JSON.stringify(sent.body).includes('Only for me'));
    assert.deepEqual((await call('ben', 'get', '/check-ins')).body.data.items, []);
    assert.equal((await post({ feeling: { ...feeling, intensity: 9 } })).status, 400);

    const { id } = sent.body.data;
    await call('anna', 'delete', `/couple/messages/${id}`);
    assert.equal((await call('anna', 'post', '/couple/messages', { id, text: 'x' })).body.data.feeling, null);
    assert.equal((await call('anna', 'get', '/check-ins')).body.data.items.length, 1);
  });

  it('keeps a note a note after an edit, but not after deleting it', async () => {
    const id = randomUUID();
    const post = (body: object = {}) =>
      call('anna', 'post', '/couple/messages', { id, text: 'I need some rest.', ...body });

    assert.equal((await post({ isNote: true })).body.data.isNote, true);
    await call('anna', 'patch', `/couple/messages/${id}`, { text: 'I need a little rest.' });
    assert.equal((await post()).body.data.isNote, true);
    await call('anna', 'delete', `/couple/messages/${id}`);
    assert.equal((await post()).body.data.isNote, false);
    assert.equal((await send('anna', 'Hello')).body.data.isNote, false);
  });

  it('keeps the flower of a thank-you card until it is deleted', async () => {
    const id = randomUUID();
    const post = (flower?: string) =>
      call('anna', 'post', '/couple/messages', { id, text: 'Thank you for listening.', flower });

    assert.equal((await post('orchid')).status, 400);
    assert.equal((await post('tulip')).body.data.flower, 'tulip');
    await call('anna', 'patch', `/couple/messages/${id}`, { text: 'Thank you for today.' });
    assert.equal((await post('tulip')).body.data.flower, 'tulip');
    await call('anna', 'delete', `/couple/messages/${id}`);
    assert.equal((await post('tulip')).body.data.flower, null);
  });

  it('keeps one reaction per person', async () => {
    const { id } = (await send('anna', 'Hello')).body.data;
    const react = (from: string, reaction: string | null) =>
      call(from, 'put', `/couple/messages/${id}/reaction`, { reaction });
    const reactions = async () => (await send('anna', 'x', id)).body.data.reactions;

    await react('ben', '👍');
    await react('ben', '❤️');
    await react('anna', '😂');
    assert.deepEqual(await reactions(), { ben: '❤️', anna: '😂' });
    await react('ben', null);
    assert.deepEqual(await reactions(), { anna: '😂' });
    assert.equal((await react('ben', 'x')).status, 400);
  });

  it('is closed to outsiders and to both people after leaving', async () => {
    const { id } = (await send('anna', 'Hello')).body.data;
    assert.equal((await send('cara', 'Hi')).status, 409);
    await call('ben', 'delete', '/pairing');
    for (const person of ['anna', 'ben']) {
      assert.equal((await send(person, 'Still there?')).status, 409);
    }
    assert.equal((await call('anna', 'delete', `/couple/messages/${id}`)).status, 409);
  });
});

describe('notifications', () => {
  it('hides the words unless the recipient allows a preview', async () => {
    await send('anna', 'A secret');
    await settle();
    assert.deepEqual(pushes[0], {
      tokens: ['ben-phone'],
      push: { title: 'Miles & Mine', body: 'New message from anna', url: '/chat' },
    });

    await call('ben', 'patch', '/notifications/settings', { showPreview: true });
    await send('anna', 'Dinner?');
    await settle();
    assert.equal(pushes[1]?.push.body, 'Dinner?');
  });

  it('sends nothing when messages are off or it is quiet time', async () => {
    await call('ben', 'patch', '/notifications/settings', { messages: false });
    await send('anna', 'One');
    await call('ben', 'patch', '/notifications/settings', {
      messages: true,
      quietHours: { start: '00:00', end: '23:59' },
    });
    const minute = new Intl.DateTimeFormat('en-GB', {
      timeZone: DEFAULT_SETTINGS.timeZone,
      timeStyle: 'short',
    }).format(new Date());
    if (minute < '23:58') {
      await send('anna', 'Two');
      await settle();
      assert.equal(pushes.length, 0);
    }
  });

  it('follows a phone to the account that is signed in on it', async () => {
    await call('cara', 'put', '/notifications/device', { token: 'ben-phone' });
    await send('anna', 'For ben only');
    await settle();
    assert.equal(pushes.length, 0);

    await call('ben', 'delete', '/notifications/device', { token: 'ben-phone' });
    await call('ben', 'put', '/notifications/device', { token: 'ben-phone' });
    await call('ben', 'delete', '/notifications/device', { token: 'ben-phone' });
    await send('anna', 'Signed out');
    await settle();
    assert.equal(pushes.length, 0);
  });

  it('forgets a phone that no longer accepts notifications', async () => {
    expiredTokens = ['ben-phone'];
    await send('anna', 'One');
    await settle();
    await send('anna', 'Two');
    await settle();
    assert.equal(pushes.length, 1);
  });

  it('handles quiet hours that run past midnight, in the person’s time zone', () => {
    const settings = { ...DEFAULT_SETTINGS, quietHours: { start: '22:00', end: '07:00' } };
    // India is 5 hours 30 minutes ahead of UTC.
    assert.equal(isQuiet(settings, new Date('2026-06-15T16:29:00Z')), false);
    assert.equal(isQuiet(settings, new Date('2026-06-15T16:30:00Z')), true);
    assert.equal(isQuiet(settings, new Date('2026-06-15T19:00:00Z')), true);
    assert.equal(isQuiet(settings, new Date('2026-06-16T01:30:00Z')), false);
    assert.equal(isQuiet({ ...settings, timeZone: 'UTC' }, new Date('2026-06-15T19:00:00Z')), false);
  });

  it('rejects invalid settings', async () => {
    for (const invalid of [
      { quietHours: { start: '25:00', end: '07:00' } },
      { timeZone: 'Nowhere/City' },
      { messages: 'yes' },
    ]) {
      assert.equal((await call('ben', 'patch', '/notifications/settings', invalid)).status, 400);
    }
  });
});
