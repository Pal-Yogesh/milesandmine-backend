import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { toSpace } from '../couple/space.js';
import type { PairingStore, PairingTransaction } from './pairing.store.js';

export function createFirestorePairingStore(db: Firestore): PairingStore {
  const users = db.collection('users');
  const invites = db.collection('invites');
  const couples = db.collection('couples');

  function wrap(transaction: Transaction): PairingTransaction {
    return {
      async getUser(id) {
        const data = (await transaction.get(users.doc(id))).data();
        if (!data) return null;
        return {
          id,
          displayName: data.displayName ?? null,
          coupleId: data.coupleId ?? null,
          inviteCode: data.inviteCode ?? null,
        };
      },

      async getInvite(code) {
        const data = (await transaction.get(invites.doc(code))).data();
        if (!data) return null;
        return {
          code,
          inviterId: data.inviterId,
          joinerId: data.joinerId,
          expiresAt: data.expiresAt.toDate(),
        };
      },

      async getCouple(id) {
        const data = (await transaction.get(couples.doc(id))).data();
        if (!data) return null;
        return {
          id,
          memberIds: data.memberIds,
          space: toSpace(data),
          createdAt: data.createdAt.toDate(),
          closedAt: data.closedAt?.toDate() ?? null,
        };
      },

      setMembership: (userId, membership) => {
        transaction.update(users.doc(userId), membership);
      },
      createInvite: ({ code, ...fields }) => {
        transaction.create(invites.doc(code), fields);
      },
      setJoiner: (code, joinerId) => {
        transaction.update(invites.doc(code), { joinerId });
      },
      deleteInvite: (code) => {
        transaction.delete(invites.doc(code));
      },
      createCouple: ({ id, ...fields }) => {
        transaction.create(couples.doc(id), fields);
      },
      closeCouple: (id, closedAt) => {
        transaction.update(couples.doc(id), { closedAt });
      },
    };
  }

  return {
    read: (work) =>
      db.runTransaction((transaction) => work(wrap(transaction)), { readOnly: true }),
    write: (work) => db.runTransaction((transaction) => work(wrap(transaction))),
  };
}
