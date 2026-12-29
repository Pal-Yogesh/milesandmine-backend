import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

import type { Documents, DocumentTransaction } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import { PAGE_SIZE, toPage, type Page } from '../../lib/pagination.js';
import { requireProfile } from '../users/require-profile.js';
import type { createEntrySchema, Entry, Kind } from './writing.schema.js';

/** Private to the writer. No route returns these to anyone else, and nothing is ever sent. */
export function createWritingService(documents: Documents) {
  const collection = (userId: string, kind: Kind) => `users/${userId}/${kind}`;

  async function requireEntry(tx: DocumentTransaction, path: string, id: string): Promise<Entry> {
    const data = await tx.get(path);
    if (!data) throw new HttpError(404, 'ENTRY_NOT_FOUND', 'This page no longer exists.');
    return { ...data, id } as Entry;
  }

  return {
    list(userId: string, kind: Kind, before?: string): Promise<Page<Entry>> {
      return documents.read(async (tx) => {
        const rows = await tx.list(collection(userId, kind), {
          orderBy: 'createdAt',
          direction: 'desc',
          before,
          limit: PAGE_SIZE + 1,
        });
        return toPage(rows as Entry[]);
      });
    },

    get(userId: string, kind: Kind, id: string): Promise<Entry> {
      return documents.read((tx) => requireEntry(tx, `${collection(userId, kind)}/${id}`, id));
    },

    create(
      userId: string,
      kind: Kind,
      input: z.infer<typeof createEntrySchema>,
    ): Promise<Entry> {
      return documents.write(async (tx) => {
        await requireProfile(tx, userId);
        const id = randomUUID();
        const now = new Date().toISOString();
        const data = { ...input, createdAt: now, updatedAt: now };
        tx.set(`${collection(userId, kind)}/${id}`, data);
        return { ...data, id };
      });
    },

    update(userId: string, kind: Kind, id: string, text: string): Promise<Entry> {
      return documents.write(async (tx) => {
        const path = `${collection(userId, kind)}/${id}`;
        const entry = await requireEntry(tx, path, id);
        const changes = { text, updatedAt: new Date().toISOString() };
        tx.update(path, changes);
        return { ...entry, ...changes };
      });
    },

    remove(userId: string, kind: Kind, id: string): Promise<void> {
      return documents.write(async (tx) => tx.delete(`${collection(userId, kind)}/${id}`));
    },
  };
}
