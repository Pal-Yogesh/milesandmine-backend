import type { Data, Documents, DocumentTransaction } from '../src/lib/documents.js';
import { toSpace } from '../src/modules/couple/space.js';
import type {
  Couple,
  Invite,
  PairingStore,
  PairingTransaction,
} from '../src/modules/pairing/pairing.store.js';
import type { UserProfile, UserRepository } from '../src/modules/users/users.repository.js';

type UserRecord = UserProfile & { coupleId?: string | null; inviteCode?: string | null };

/** In-memory data that both stores share, the way both use one Firestore. */
export function createMemoryStores() {
  const records = new Map<string, UserRecord>();
  const invites = new Map<string, Invite>();
  const couples = new Map<string, Omit<Couple, 'space'> & Data>();

  const toProfile = ({ coupleId, inviteCode, ...profile }: UserRecord): UserProfile => profile;

  const users: UserRepository = {
    findById: async (id) => {
      const record = records.get(id);
      return record ? toProfile(record) : null;
    },
    createIfMissing: async (profile) => {
      const record = records.get(profile.id) ?? profile;
      records.set(profile.id, record);
      return toProfile(record);
    },
    update: async (id, changes) => {
      const record = records.get(id);
      if (!record) return null;
      const updated = { ...record, ...changes };
      records.set(id, updated);
      return toProfile(updated);
    },
  };

  /** Enforces Firestore's rules: reads before writes, and no writes in a read. */
  function begin(readOnly: boolean): { tx: PairingTransaction; commit: () => void } {
    const writes: (() => void)[] = [];
    const read = <T>(value: T): Promise<T> => {
      if (writes.length > 0) throw new Error('Read after write in a transaction.');
      return Promise.resolve(value);
    };
    const write = (apply: () => void) => {
      if (readOnly) throw new Error('Write in a read-only transaction.');
      writes.push(apply);
    };

    return {
      commit: () => writes.forEach((apply) => apply()),
      tx: {
        getUser: (id) => {
          const record = records.get(id);
          return read(
            record
              ? {
                  id,
                  displayName: record.displayName,
                  coupleId: record.coupleId ?? null,
                  inviteCode: record.inviteCode ?? null,
                }
              : null,
          );
        },
        getInvite: (code) => read(invites.get(code) ?? null),
        getCouple: (id) => {
          const couple = couples.get(id);
          return read(couple ? { ...couple, space: toSpace(couple) } : null);
        },
        setMembership: (id, membership) =>
          write(() => records.set(id, { ...records.get(id)!, ...membership })),
        createInvite: (invite) => write(() => invites.set(invite.code, invite)),
        setJoiner: (code, joinerId) =>
          write(() => invites.set(code, { ...invites.get(code)!, joinerId })),
        deleteInvite: (code) => write(() => invites.delete(code)),
        createCouple: (couple) => write(() => couples.set(couple.id, couple)),
        closeCouple: (id, closedAt) =>
          write(() => couples.set(id, { ...couples.get(id)!, closedAt })),
      },
    };
  }

  const pairing: PairingStore = {
    read: (work) => work(begin(true).tx),
    write: async (work) => {
      const { tx, commit } = begin(false);
      const result = await work(tx);
      commit();
      return result;
    },
  };

  const documentsByPath = new Map<string, Data>();

  function beginDocuments(): { tx: DocumentTransaction; commit: () => void } {
    const writes: (() => void)[] = [];
    const assertCanRead = () => {
      if (writes.length > 0) throw new Error('Read after write in a transaction.');
    };

    return {
      commit: () => writes.forEach((apply) => apply()),
      tx: {
        get: async (path) => {
          assertCanRead();
          const [collection, id = '', ...rest] = path.split('/');
          if (rest.length === 0 && collection === 'users') return records.get(id) ?? null;
          if (rest.length === 0 && collection === 'couples') return couples.get(id) ?? null;
          return documentsByPath.get(path) ?? null;
        },
        list: async (collection, { orderBy, direction, before, from, limit }) => {
          assertCanRead();
          const key = (row: Data) => String(row[orderBy]);
          const rows = [...documentsByPath]
            .filter(([path]) => path.slice(0, path.lastIndexOf('/')) === collection)
            .map(([path, data]) => ({ ...data, id: path.slice(path.lastIndexOf('/') + 1) }))
            .filter((row) => (!before || key(row) < before) && (!from || key(row) >= from))
            .sort((a, b) => key(a).localeCompare(key(b)));
          return (direction === 'desc' ? rows.reverse() : rows).slice(0, limit);
        },
        set: (path, data) => void writes.push(() => documentsByPath.set(path, data)),
        update: (path, data) =>
          void writes.push(() => {
            const [collection, id = '', ...rest] = path.split('/');
            if (rest.length === 0 && collection === 'couples') {
              couples.set(id, { ...couples.get(id)!, ...data });
            } else {
              documentsByPath.set(path, { ...documentsByPath.get(path), ...data });
            }
          }),
        delete: (path) => void writes.push(() => documentsByPath.delete(path)),
      },
    };
  }

  const documents: Documents = {
    read: (work) => work(beginDocuments().tx),
    write: async (work) => {
      const { tx, commit } = beginDocuments();
      const result = await work(tx);
      commit();
      return result;
    },
  };

  return { users, pairing, documents, couples };
}
