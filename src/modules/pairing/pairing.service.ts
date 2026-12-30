import { randomUUID } from 'node:crypto';

import { HttpError } from '../../lib/http-error.js';
import type { Space } from '../couple/space.js';
import { generateInviteCode } from './invite-code.js';
import type { Invite, PairingStore, PairingTransaction, PairingUser } from './pairing.store.js';

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;

export type PairingState =
  | { status: 'none' }
  | { status: 'inviting'; code: string; expiresAt: string }
  | { status: 'confirming'; code: string; partnerName: string }
  | { status: 'waiting'; partnerName: string }
  | { status: 'paired'; coupleId: string; partnerName: string; space: Space; since: string };

const FALLBACK_NAME = 'Your partner';

/** One answer for unknown, used and expired codes, so a stranger learns nothing. */
const inviteNotFound = () =>
  new HttpError(404, 'INVITE_NOT_FOUND', 'This code is not active. Ask your partner for a new one.');

async function requireUser(tx: PairingTransaction, userId: string): Promise<PairingUser> {
  const user = await tx.getUser(userId);
  if (!user) throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Finish setting up your account.');
  return user;
}

/** Someone who may start or join a pair: they have a name to show and no partner yet. */
async function requireSingleUser(tx: PairingTransaction, userId: string): Promise<PairingUser> {
  const user = await requireUser(tx, userId);
  if (!user.displayName) throw new HttpError(409, 'NAME_REQUIRED', 'Add your name first.');
  if (user.coupleId) {
    throw new HttpError(409, 'ALREADY_PAIRED', 'You already have a shared space. Leave it first.');
  }
  return user;
}

export function createPairingService(
  store: PairingStore,
  now: () => Date = () => new Date(),
) {
  const isActive = (invite: Invite | null): invite is Invite =>
    invite !== null && invite.expiresAt > now();

  /** The invite the user takes part in, if it still exists. It may have expired. */
  async function findOwnInvite(tx: PairingTransaction, user: PairingUser) {
    const invite = user.inviteCode ? await tx.getInvite(user.inviteCode) : null;
    const isInvolved = invite?.inviterId === user.id || invite?.joinerId === user.id;
    return isInvolved ? invite : null;
  }

  async function findInviteToJoin(tx: PairingTransaction, user: PairingUser, code: string) {
    const invite = await tx.getInvite(code);
    if (!isActive(invite)) throw inviteNotFound();
    if (invite.inviterId === user.id) {
      throw new HttpError(400, 'OWN_INVITE', 'This is your own code. Send it to your partner.');
    }
    if (invite.joinerId && invite.joinerId !== user.id) throw inviteNotFound();
    return invite;
  }

  async function getName(tx: PairingTransaction, userId: string) {
    return (await tx.getUser(userId))?.displayName ?? FALLBACK_NAME;
  }

  return {
    getState(userId: string): Promise<PairingState> {
      return store.read(async (tx) => {
        const user = await requireUser(tx, userId);

        if (user.coupleId) {
          const couple = await tx.getCouple(user.coupleId);
          const partnerId = couple?.memberIds.find((id) => id !== userId);
          if (couple && partnerId) {
            const partnerName = await getName(tx, partnerId);
            return {
              status: 'paired',
              coupleId: couple.id,
              partnerName,
              space: couple.space,
              since: couple.createdAt.toISOString(),
            };
          }
        }

        const invite = await findOwnInvite(tx, user);
        if (!isActive(invite)) return { status: 'none' };

        if (invite.joinerId === userId) {
          return { status: 'waiting', partnerName: await getName(tx, invite.inviterId) };
        }
        if (invite.joinerId) {
          const partnerName = await getName(tx, invite.joinerId);
          return { status: 'confirming', code: invite.code, partnerName };
        }
        return {
          status: 'inviting',
          code: invite.code,
          expiresAt: invite.expiresAt.toISOString(),
        };
      });
    },

    /** Asking again returns the same active code instead of replacing it. */
    createInvite(userId: string): Promise<void> {
      return store.write(async (tx) => {
        const user = await requireSingleUser(tx, userId);
        const current = await findOwnInvite(tx, user);
        if (isActive(current) && current.inviterId === userId) return;

        const code = generateInviteCode();
        if (current) tx.deleteInvite(current.code);
        tx.createInvite({
          code,
          inviterId: userId,
          joinerId: null,
          expiresAt: new Date(now().getTime() + INVITE_LIFETIME_MS),
        });
        tx.setMembership(userId, { inviteCode: code });
      });
    },

    /** Shows who sent the code, so the person can check before asking to join. */
    previewInvite(userId: string, code: string): Promise<{ inviterName: string }> {
      return store.read(async (tx) => {
        const user = await requireSingleUser(tx, userId);
        const invite = await findInviteToJoin(tx, user, code);
        return { inviterName: await getName(tx, invite.inviterId) };
      });
    },

    /** First confirmation. The pair is not made until the inviter also confirms. */
    joinInvite(userId: string, code: string): Promise<void> {
      return store.write(async (tx) => {
        const user = await requireSingleUser(tx, userId);
        const invite = await findInviteToJoin(tx, user, code);
        const previous = await findOwnInvite(tx, user);

        if (previous && previous.code !== code) tx.deleteInvite(previous.code);
        tx.setJoiner(invite.code, userId);
        tx.setMembership(userId, { inviteCode: code });
      });
    },

    /** Second confirmation. Locks both accounts and uses up the invite in one step. */
    confirmInvite(userId: string, code: string): Promise<void> {
      return store.write(async (tx) => {
        const inviter = await requireSingleUser(tx, userId);
        const invite = await tx.getInvite(code);
        const joiner =
          isActive(invite) && invite.inviterId === userId && invite.joinerId
            ? await tx.getUser(invite.joinerId)
            : null;

        const isStillWaiting = joiner && !joiner.coupleId && joiner.inviteCode === code;
        if (!isStillWaiting || inviter.inviteCode !== code) {
          throw new HttpError(409, 'INVITE_CHANGED', 'This request is no longer active.');
        }

        const coupleId = randomUUID();
        tx.createCouple({
          id: coupleId,
          memberIds: [inviter.id, joiner.id],
          createdAt: now(),
          closedAt: null,
        });
        tx.setMembership(inviter.id, { coupleId, inviteCode: null });
        tx.setMembership(joiner.id, { coupleId, inviteCode: null });
        tx.deleteInvite(code);
      });
    },

    /** Cancels, declines or withdraws, depending on who asks. The code stops working. */
    cancelInvite(userId: string): Promise<void> {
      return store.write(async (tx) => {
        const user = await requireUser(tx, userId);
        const invite = await findOwnInvite(tx, user);

        if (invite) tx.deleteInvite(invite.code);
        if (user.inviteCode) tx.setMembership(userId, { inviteCode: null });
      });
    },

    /** Works without the partner's agreement and frees both people at once. */
    leave(userId: string): Promise<void> {
      return store.write(async (tx) => {
        const { coupleId } = await requireUser(tx, userId);
        const couple = coupleId ? await tx.getCouple(coupleId) : null;
        if (!couple) return;

        const members = await Promise.all(couple.memberIds.map((id) => tx.getUser(id)));

        tx.closeCouple(couple.id, now());
        for (const member of members) {
          if (member?.coupleId === couple.id) tx.setMembership(member.id, { coupleId: null });
        }
      });
    },
  };
}

export type PairingService = ReturnType<typeof createPairingService>;
