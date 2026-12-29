import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import type { dateSchema } from './couple.schema.js';
import { requireMembership } from './membership.js';

const MAX_DATES = 100;

export type ImportantDate = z.infer<typeof dateSchema> & { id: string; createdAt: string };

/** Birthdays, anniversaries and plans. Both partners can add and remove any of them. */
export function createDatesService(documents: Documents) {
  const listOptions = { orderBy: 'createdAt', direction: 'asc', limit: MAX_DATES } as const;

  return {
    list(userId: string): Promise<ImportantDate[]> {
      return documents.read(async (tx) => {
        const { path } = await requireMembership(tx, userId);
        return (await tx.list(`${path}/dates`, listOptions)) as ImportantDate[];
      });
    },

    create(userId: string, input: z.infer<typeof dateSchema>): Promise<ImportantDate> {
      return documents.write(async (tx) => {
        const { path } = await requireMembership(tx, userId);
        const existing = await tx.list(`${path}/dates`, listOptions);
        if (existing.length >= MAX_DATES) {
          throw new HttpError(409, 'TOO_MANY_DATES', `You can save up to ${MAX_DATES} dates.`);
        }

        const id = randomUUID();
        const data = { ...input, createdAt: new Date().toISOString() };
        tx.set(`${path}/dates/${id}`, data);
        return { ...data, id };
      });
    },

    remove(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => {
        const { path } = await requireMembership(tx, userId);
        tx.delete(`${path}/dates/${id}`);
      });
    },
  };
}
