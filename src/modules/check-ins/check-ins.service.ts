import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { PAGE_SIZE, toPage, type Page } from '../../lib/pagination.js';
import { requireProfile } from '../users/require-profile.js';
import type { CheckIn, checkInSchema } from './check-ins.schema.js';

/** Private to the writer. No route returns these to anyone else. */
export function createCheckInsService(documents: Documents) {
  const collection = (userId: string) => `users/${userId}/checkIns`;

  return {
    list(userId: string, before?: string): Promise<Page<CheckIn>> {
      return documents.read(async (tx) => {
        const rows = await tx.list(collection(userId), {
          orderBy: 'createdAt',
          direction: 'desc',
          before,
          limit: PAGE_SIZE + 1,
        });
        return toPage(rows as CheckIn[]);
      });
    },

    create(userId: string, input: z.infer<typeof checkInSchema>): Promise<CheckIn> {
      return documents.write(async (tx) => {
        await requireProfile(tx, userId);
        const id = randomUUID();
        const data = { ...input, createdAt: new Date().toISOString() };
        tx.set(`${collection(userId)}/${id}`, data);
        return { ...data, id };
      });
    },

    remove(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => tx.delete(`${collection(userId)}/${id}`));
    },
  };
}
