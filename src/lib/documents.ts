import type { Firestore } from 'firebase-admin/firestore';

export type Data = Record<string, unknown>;

export type ListOptions = {
  orderBy: string;
  direction: 'asc' | 'desc';
  /** With `desc`, only returns items whose `orderBy` value comes before this one. */
  before?: string;
  /** Only returns items whose `orderBy` value is this one or later. */
  from?: string;
  limit: number;
};

/** Firestore requires every read in a transaction to come before the first write. */
export type DocumentTransaction = {
  get(path: string): Promise<Data | null>;
  list(collection: string, options: ListOptions): Promise<(Data & { id: string })[]>;
  set(path: string, data: Data): void;
  update(path: string, data: Data): void;
  delete(path: string): void;
};

/** The small part of a document database that feature modules need. Tests use an in-memory one. */
export type Documents = {
  read<T>(work: (tx: DocumentTransaction) => Promise<T>): Promise<T>;
  write<T>(work: (tx: DocumentTransaction) => Promise<T>): Promise<T>;
};

export function createFirestoreDocuments(db: Firestore): Documents {
  function run<T>(work: (tx: DocumentTransaction) => Promise<T>, readOnly: boolean) {
    return db.runTransaction(
      (transaction) =>
        work({
          get: async (path) => (await transaction.get(db.doc(path))).data() ?? null,
          list: async (collection, { orderBy, direction, before, from, limit }) => {
            let query = db.collection(collection).orderBy(orderBy, direction).limit(limit);
            if (before) query = query.where(orderBy, '<', before);
            if (from) query = query.where(orderBy, '>=', from);
            const { docs } = await transaction.get(query);
            return docs.map((doc) => ({ ...doc.data(), id: doc.id }));
          },
          set: (path, data) => void transaction.set(db.doc(path), data),
          update: (path, data) => void transaction.update(db.doc(path), data),
          delete: (path) => void transaction.delete(db.doc(path)),
        }),
      readOnly ? { readOnly: true } : undefined,
    );
  }

  return { read: (work) => run(work, true), write: (work) => run(work, false) };
}
