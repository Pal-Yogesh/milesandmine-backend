import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';

import request from 'supertest';

import {
  createDailyQuestionService,
  pickQuestion,
} from '../src/modules/couple/daily-question.service.js';
import { QUESTIONS } from '../src/modules/couple/questions.js';
import { createPairingService } from '../src/modules/pairing/pairing.service.js';
import { createTestApp } from './create-test-app.js';
import { createMemoryStores } from './memory-stores.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

let call: (id: string, method: Method, path: string, body?: object) => request.Test;

async function pair(first: string, second: string) {
  const { code } = (await call(first, 'post', '/pairing/invite')).body.data;
  await call(second, 'post', '/pairing/invite/join', { code });
  await call(first, 'post', '/pairing/invite/confirm', { code });
}

beforeEach(async () => {
  const app = createTestApp();
  call = (id, method, path, body) =>
    request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer token-${id}`).send(body);
  for (const id of ['anna', 'ben', 'cara']) {
    await call(id, 'put', '/users/me', { dateOfBirth: '1995-04-02' });
    await call(id, 'patch', '/users/me', { displayName: id });
  }
});

describe('private space', () => {
  it('keeps writing private to its author, even from a partner', async () => {
    await pair('anna', 'ben');
    const { id } = (await call('anna', 'post', '/writing/letters', { text: ' Dear you ' })).body.data;
    const path = `/writing/letters/${id}`;

    assert.equal((await call('anna', 'get', path)).body.data.text, 'Dear you');
    assert.equal((await call('ben', 'get', path)).status, 404);
    assert.equal((await call('ben', 'patch', path, { text: 'x' })).status, 404);
    await call('ben', 'delete', path);
    assert.deepEqual((await call('ben', 'get', '/writing/letters')).body.data.items, []);
    assert.deepEqual((await call('anna', 'get', '/writing/journal')).body.data.items, []);

    assert.equal((await call('anna', 'patch', path, { text: 'New' })).body.data.text, 'New');
    await call('anna', 'delete', path);
    assert.equal((await call('anna', 'get', path)).status, 404);
  });

  it('pages through check-ins, newest first', async () => {
    const checkIn = { feeling: 'sad', need: 'rest' };
    for (let intensity = 0; intensity < 23; intensity++) {
      await call('anna', 'post', '/check-ins', { ...checkIn, intensity: (intensity % 5) + 1 });
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    const first = (await call('anna', 'get', '/check-ins')).body.data;
    const second = (await call('anna', 'get', `/check-ins?before=${first.nextCursor}`)).body.data;
    assert.deepEqual([first.items.length, second.items.length, second.nextCursor], [20, 3, null]);
    const ids = [...first.items, ...second.items].map((item) => item.id);
    assert.equal(new Set(ids).size, 23);
    assert.ok(first.items[0].createdAt > second.items[2].createdAt);
  });

  it('lists the check-ins of one period', async () => {
    const add = async () => {
      const body = { feeling: 'calm', intensity: 2, need: 'rest' };
      const { data } = (await call('anna', 'post', '/check-ins', body)).body;
      await new Promise((resolve) => setTimeout(resolve, 2));
      return data;
    };
    const [, second, third, fourth] = [await add(), await add(), await add(), await add()];
    const path = `/check-ins?from=${second.createdAt}&before=${fourth.createdAt}`;
    const { items, nextCursor } = (await call('anna', 'get', path)).body.data;

    assert.deepEqual(items.map((item: { id: string }) => item.id), [third.id, second.id]);
    assert.equal(nextCursor, null);
    assert.equal((await call('anna', 'get', '/check-ins?from=yesterday')).status, 400);
  });

  it('saves a repeated check-in once, and opens it only for its author', async () => {
    await pair('anna', 'ben');
    const id = randomUUID();
    const checkIn = { id, feeling: 'sad', intensity: 4, need: 'rest', note: 'Private' };
    const first = (await call('anna', 'post', '/check-ins', checkIn)).body.data;
    const again = (await call('anna', 'post', '/check-ins', checkIn)).body.data;

    assert.deepEqual(again, first);
    assert.equal((await call('anna', 'get', '/check-ins')).body.data.items.length, 1);
    assert.equal((await call('anna', 'get', `/check-ins/${id}`)).body.data.note, 'Private');
    assert.equal((await call('ben', 'get', `/check-ins/${id}`)).status, 404);
    await call('ben', 'delete', `/check-ins/${id}`);
    assert.equal((await call('anna', 'get', `/check-ins/${id}`)).status, 200);
  });

  it('stores nothing for someone who has not passed the age check', async () => {
    assert.equal((await call('stranger', 'post', '/writing/journal', { text: 'x' })).status, 404);
  });

  it('rejects unknown kinds, feelings and ids', async () => {
    assert.equal((await call('anna', 'get', '/writing/secrets')).status, 400);
    assert.equal((await call('anna', 'get', '/writing/journal/not-an-id')).status, 400);
    const bad = { feeling: 'fine', intensity: 9, need: 'rest' };
    assert.equal((await call('anna', 'post', '/check-ins', bad)).status, 400);
  });
});

describe('shared space', () => {
  it('reveals answers only after both have responded', async () => {
    await pair('anna', 'ben');
    const { date } = (await call('anna', 'get', '/couple/question')).body.data;

    const waiting = await call('anna', 'put', '/couple/question', { date, text: 'Tea' });
    assert.deepEqual(waiting.body.data.myAnswer, { text: 'Tea' });
    assert.equal(waiting.body.data.partnerAnswer, null);
    const unanswered = (await call('ben', 'get', '/couple/question')).body.data;
    assert.equal(unanswered.partnerAnswer, null);
    assert.equal(JSON.stringify(unanswered).includes('Tea'), false);

    const revealed = await call('ben', 'put', '/couple/question', { date, text: null });
    assert.deepEqual(revealed.body.data.partnerAnswer, { text: 'Tea' });
    assert.deepEqual((await call('anna', 'get', '/couple/question')).body.data.partnerAnswer, {
      text: null,
    });
    const late = await call('anna', 'put', '/couple/question', { date, text: 'Coffee' });
    assert.equal(late.body.error.code, 'ALREADY_REVEALED');
  });

  it('closes to both people as soon as one leaves, and starts empty with someone new', async () => {
    await pair('anna', 'ben');
    const date = { title: 'Anniversary', date: '2024-02-29', repeatsYearly: true };
    const { id } = (await call('anna', 'post', '/couple/dates', date)).body.data;
    assert.equal((await call('ben', 'get', '/couple/dates')).body.data[0].title, 'Anniversary');
    assert.equal((await call('cara', 'get', '/couple/dates')).body.error.code, 'NOT_PAIRED');

    await call('ben', 'delete', '/pairing');
    for (const person of ['anna', 'ben']) {
      assert.equal((await call(person, 'get', '/couple/dates')).status, 409);
      assert.equal((await call(person, 'delete', `/couple/dates/${id}`)).status, 409);
      assert.equal((await call(person, 'get', '/couple/question')).status, 409);
    }

    await pair('anna', 'cara');
    assert.deepEqual((await call('cara', 'get', '/couple/dates')).body.data, []);
  });

  it('changes the question at midnight in India', async () => {
    const { users, pairing, documents } = createMemoryStores();
    for (const id of ['anna', 'ben']) {
      await users.createIfMissing({
        id,
        isAdult: true,
        adultConfirmedAt: '',
        displayName: id,
        focus: 'couple',
      });
    }
    const pairs = createPairingService(pairing);
    await pairs.createInvite('anna');
    const state = await pairs.getState('anna');
    assert.ok(state.status === 'inviting');
    await pairs.joinInvite('ben', state.code);
    await pairs.confirmInvite('anna', state.code);

    let now = new Date('2026-06-15T18:29:00Z');
    const service = createDailyQuestionService(documents, () => now);
    const before = await service.get('anna');
    now = new Date('2026-06-15T18:31:00Z');
    const after = await service.get('anna');
    assert.deepEqual([before.date, after.date], ['2026-06-15', '2026-06-16']);
    assert.notEqual(before.question, after.question);
    await assert.rejects(service.answer('anna', before.date, 'Late'), /new day/i);
  });

  it('shares one name and theme between both partners', async () => {
    await pair('anna', 'ben');
    const getSpace = async (id: string) => (await call(id, 'get', '/pairing')).body.data.space;

    assert.deepEqual(await getSpace('ben'), { name: null, theme: 'candlelight' });
    await call('anna', 'patch', '/couple/space', { name: ' Our Quiet Corner ' });
    const { body } = await call('ben', 'patch', '/couple/space', { theme: 'ivory' });
    assert.deepEqual(body.data, { name: 'Our Quiet Corner', theme: 'ivory' });
    assert.deepEqual(await getSpace('anna'), body.data);

    for (const invalid of [{}, { theme: 'neon' }, { name: ' ' }, { name: 'x'.repeat(31) }]) {
      assert.equal((await call('anna', 'patch', '/couple/space', invalid)).status, 400);
    }
  });

  it('refuses changes to a space from outsiders and after leaving', async () => {
    await pair('anna', 'ben');
    assert.equal((await call('cara', 'patch', '/couple/space', { theme: 'plum' })).status, 409);
    await call('ben', 'delete', '/pairing');
    assert.equal((await call('anna', 'patch', '/couple/space', { theme: 'plum' })).status, 409);

    await pair('anna', 'cara');
    const { space } = (await call('anna', 'get', '/pairing')).body.data;
    assert.deepEqual(space, { name: null, theme: 'candlelight' });
  });

  it('uses every question once before repeating', () => {
    const days = QUESTIONS.map((_, index) =>
      new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    );
    assert.equal(new Set(days.map((day) => pickQuestion('abc', day))).size, QUESTIONS.length);
  });
});
