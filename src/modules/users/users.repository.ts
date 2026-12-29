import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import type { z } from 'zod';

import type { focusSchema, updateProfileSchema } from './users.schema.js';

export type Focus = z.infer<typeof focusSchema>;

export type ProfileChanges = z.infer<typeof updateProfileSchema>;

export type UserProfile = {
  id: string;
  isAdult: true;
  adultConfirmedAt: string;
  /** Null until the person has entered one. A partner can see it. */
  displayName: string | null;
  /** Null until the person has chosen. */
  focus: Focus | null;
};

export type UserRepository = {
  findById(id: string): Promise<UserProfile | null>;
  /** Keeps the existing profile if there is one, so a retried request is harmless. */
  createIfMissing(profile: UserProfile): Promise<UserProfile>;
  /** Resolves to null when there is no profile to update. */
  update(id: string, changes: ProfileChanges): Promise<UserProfile | null>;
};

function toProfile(id: string, data: DocumentData): UserProfile {
  return {
    id,
    isAdult: data.isAdult,
    adultConfirmedAt: data.adultConfirmedAt,
    displayName: data.displayName ?? null,
    focus: data.focus ?? null,
  };
}

export function createFirestoreUserRepository(db: Firestore): UserRepository {
  const users = db.collection('users');

  return {
    async findById(id) {
      const data = (await users.doc(id).get()).data();
      return data ? toProfile(id, data) : null;
    },

    async createIfMissing(profile) {
      const { id, ...fields } = profile;
      const ref = users.doc(id);

      return db.runTransaction(async (transaction) => {
        const data = (await transaction.get(ref)).data();
        if (data) return toProfile(id, data);
        transaction.create(ref, fields);
        return profile;
      });
    },

    async update(id, changes) {
      const ref = users.doc(id);

      return db.runTransaction(async (transaction) => {
        const data = (await transaction.get(ref)).data();
        if (!data) return null;
        transaction.update(ref, changes);
        return toProfile(id, { ...data, ...changes });
      });
    },
  };
}
