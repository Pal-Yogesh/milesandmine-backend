import type { Space } from '../couple/space.js';

export type PairingUser = {
  id: string;
  displayName: string | null;
  coupleId: string | null;
  /** The one invite this person is part of, as inviter or as the person joining. */
  inviteCode: string | null;
};

export type Invite = {
  code: string;
  inviterId: string;
  /** Set once someone asks to join. It never changes: a withdrawn invite is deleted. */
  joinerId: string | null;
  expiresAt: Date;
};

export type Couple = {
  id: string;
  memberIds: [string, string];
  space: Space;
  createdAt: Date;
  closedAt: Date | null;
};

/** Firestore requires every read in a transaction to come before the first write. */
export type PairingTransaction = {
  getUser(id: string): Promise<PairingUser | null>;
  getInvite(code: string): Promise<Invite | null>;
  getCouple(id: string): Promise<Couple | null>;

  setMembership(
    userId: string,
    membership: Partial<Pick<PairingUser, 'coupleId' | 'inviteCode'>>,
  ): void;
  createInvite(invite: Invite): void;
  setJoiner(code: string, joinerId: string): void;
  deleteInvite(code: string): void;
  createCouple(couple: Omit<Couple, 'space'>): void;
  closeCouple(id: string, closedAt: Date): void;
};

export type PairingStore = {
  /** Reads one consistent snapshot. */
  read<T>(work: (transaction: PairingTransaction) => Promise<T>): Promise<T>;
  /** All or nothing. `work` may run again if another request changed the same records. */
  write<T>(work: (transaction: PairingTransaction) => Promise<T>): Promise<T>;
};
