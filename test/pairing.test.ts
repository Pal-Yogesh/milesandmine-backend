import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import request from 'supertest';

import { createPairingService } from '../src/modules/pairing/pairing.service.js';
import { createTestApp } from './create-test-app.js';
import { createMemoryStores } from './memory-stores.js';

async function setUp(...names: string[]) {
  const { users, pairing, couples } = createMemoryStores();
  const clock = { now: new Date('2026-06-15T12:00:00Z') };
  for (const id of names) {
    await users.createIfMissing({
      id,
      isAdult: true,
      adultConfirmedAt: '2026-06-15T12:00:00Z',
      displayName: id.toUpperCase(),
      focus: 'couple',
    });
  }
  const service = createPairingService(pairing, () => clock.now);

  async function invite(userId: string) {
    await service.createInvite(userId);
    const state = await service.getState(userId);
    assert.ok(state.status === 'inviting');
    return state.code;
  }

  return { service, users, couples, clock, invite };
}

const code = (expected: string) => (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === expected;

describe('pairing', () => {
  it('pairs two people only after both confirm', async () => {
    const { service, invite } = await setUp('anna', 'ben');
    const inviteCode = await invite('anna');

    assert.deepEqual(await service.previewInvite('ben', inviteCode), { inviterName: 'ANNA' });
    await service.joinInvite('ben', inviteCode);
    assert.deepEqual(await service.getState('ben'), { status: 'waiting', partnerName: 'ANNA' });
    assert.deepEqual(await service.getState('anna'), {
      status: 'confirming',
      code: inviteCode,
      partnerName: 'BEN',
    });

    await service.confirmInvite('anna', inviteCode);
    assert.partialDeepStrictEqual(await service.getState('anna'), {
      status: 'paired',
      partnerName: 'BEN',
      space: { name: null, theme: 'candlelight' },
    });
    assert.partialDeepStrictEqual(await service.getState('ben'), {
      status: 'paired',
      partnerName: 'ANNA',
      space: { name: null, theme: 'candlelight' },
    });
  });

  it('only lets the inviter give the final confirmation', async () => {
    const { service, invite } = await setUp('anna', 'ben');
    const inviteCode = await invite('anna');
    await assert.rejects(service.confirmInvite('anna', inviteCode), code('INVITE_CHANGED'));
    await service.joinInvite('ben', inviteCode);
    await assert.rejects(service.confirmInvite('ben', inviteCode), code('INVITE_CHANGED'));
  });

  it('gives strangers the same answer for used, expired and unknown codes', async () => {
    const { service, invite, clock } = await setUp('anna', 'ben', 'cara', 'dev');
    const used = await invite('anna');
    await service.joinInvite('ben', used);
    const expired = await invite('dev');
    await assert.rejects(service.previewInvite('cara', used), code('INVITE_NOT_FOUND'));

    clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
    await assert.rejects(service.previewInvite('cara', expired), code('INVITE_NOT_FOUND'));
    await assert.rejects(service.confirmInvite('anna', used), code('INVITE_CHANGED'));
    await assert.rejects(service.previewInvite('cara', 'ZZZZZZZZ'), code('INVITE_NOT_FOUND'));
    assert.deepEqual(await service.getState('ben'), { status: 'none' });
  });

  it('cancels your own invite when you join someone else', async () => {
    const { service, invite } = await setUp('anna', 'ben');
    const fromAnna = await invite('anna');
    const fromBen = await invite('ben');
    await service.joinInvite('ben', fromAnna);
    await assert.rejects(service.joinInvite('anna', fromBen), code('INVITE_NOT_FOUND'));
    await service.confirmInvite('anna', fromAnna);
    assert.equal((await service.getState('ben')).status, 'paired');
  });

  it('refuses a second partner', async () => {
    const { service, invite } = await setUp('anna', 'ben', 'cara');
    const fromAnna = await invite('anna');
    await service.joinInvite('ben', fromAnna);
    await service.confirmInvite('anna', fromAnna);

    const fromCara = await invite('cara');
    await assert.rejects(service.createInvite('anna'), code('ALREADY_PAIRED'));
    await assert.rejects(service.joinInvite('ben', fromCara), code('ALREADY_PAIRED'));
  });

  it('stops working once either side cancels', async () => {
    const { service, invite } = await setUp('anna', 'ben');
    for (const person of ['anna', 'ben']) {
      const inviteCode = await invite('anna');
      await service.joinInvite('ben', inviteCode);
      await service.cancelInvite(person);
      assert.deepEqual(await service.getState('anna'), { status: 'none' });
      assert.deepEqual(await service.getState('ben'), { status: 'none' });
      await assert.rejects(service.confirmInvite('anna', inviteCode), code('INVITE_CHANGED'));
    }
  });

  it('lets either person leave alone and pair again', async () => {
    const { service, invite, couples } = await setUp('anna', 'ben', 'cara');
    const first = await invite('anna');
    await service.joinInvite('ben', first);
    await service.confirmInvite('anna', first);

    await service.leave('ben');
    await service.leave('ben');
    assert.deepEqual(await service.getState('anna'), { status: 'none' });
    assert.ok([...couples.values()][0]?.closedAt);

    const second = await invite('anna');
    await service.joinInvite('cara', second);
    await service.confirmInvite('anna', second);
    assert.partialDeepStrictEqual(await service.getState('anna'), {
      status: 'paired',
      partnerName: 'CARA',
      space: { name: null, theme: 'candlelight' },
    });
    assert.deepEqual(await service.getState('ben'), { status: 'none' });
  });

  it('keeps the same code when asked twice, and rejects your own code', async () => {
    const { service, invite } = await setUp('anna');
    const inviteCode = await invite('anna');
    assert.equal(await invite('anna'), inviteCode);
    await assert.rejects(service.previewInvite('anna', inviteCode), code('OWN_INVITE'));
  });
});

describe('/pairing', () => {
  it('accepts codes as people type them and limits wrong guesses', async () => {
    const app = createTestApp();
    const call = (id: string, method: 'get' | 'post' | 'put' | 'patch', path: string, body = {}) =>
      request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer token-${id}`).send(body);

    for (const id of ['anna', 'ben']) {
      await call(id, 'put', '/users/me', { dateOfBirth: '1995-04-02' });
      assert.equal((await call(id, 'post', '/pairing/invite')).body.error.code, 'NAME_REQUIRED');
      await call(id, 'patch', '/users/me', { displayName: id });
    }

    const { code: inviteCode } = (await call('anna', 'post', '/pairing/invite')).body.data;
    const typed = `${inviteCode.slice(0, 4)}-${inviteCode.slice(4)}`.toLowerCase();
    const preview = await call('ben', 'post', '/pairing/invite/preview', { code: typed });
    assert.deepEqual(preview.body.data, { inviterName: 'anna' });

    for (let i = 0; i < 10; i++) {
      const wrong = await call('ben', 'post', '/pairing/invite/preview', { code: 'ZZZZZZZZ' });
      assert.equal(wrong.status, 404);
    }
    const blocked = await call('ben', 'post', '/pairing/invite/join', { code: inviteCode });
    assert.equal(blocked.status, 429);
    assert.equal((await request(app).get('/api/v1/pairing')).status, 401);
  });
});
