import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import { PAGE_SIZE, toPage, type Page } from '../../lib/pagination.js';
import { requireProfile } from '../users/require-profile.js';
import type { CheckIn, listSchema, newCheckInSchema } from './check-ins.schema.js';

/** Large enough that one month nearly always fits in a single page. */
const PERIOD_PAGE_SIZE = 100;

/** Private to the writer. No route returns these to anyone else. */
export function createCheckInsService(documents: Documents) {
  const collection = (userId: string) => `users/${userId}/checkIns`;

  return {
    list(userId: string, { before, from }: z.infer<typeof listSchema>): Promise<Page<CheckIn>> {
      const size = from ? PERIOD_PAGE_SIZE : PAGE_SIZE;
      return documents.read(async (tx) => {
        const rows = await tx.list(collection(userId), {
          orderBy: 'createdAt',
          direction: 'desc',
          before,
          from,
          limit: size + 1,
        });
        return toPage(rows as CheckIn[], size);
      });
    },

    get(userId: string, id: string): Promise<CheckIn> {
      return documents.read(async (tx) => {
        const checkIn = await tx.get(`${collection(userId)}/${id}`);
        if (!checkIn) {
          throw new HttpError(404, 'CHECK_IN_NOT_FOUND', 'This check-in no longer exists.');
        };
        return { ...checkIn, id } as CheckIn;
      });
    },

    create(
      userId: string,
      { id = randomUUID(), ...input }: z.infer<typeof newCheckInSchema>,
    ): Promise<CheckIn> {
      return documents.write(async (tx) => {
        await requireProfile(tx, userId);
        const path = `${collection(userId)}/${id}`;
        // The same id again is a second try: it updates the check-in and keeps its time.
        const saved = (await tx.get(path)) as CheckIn | null;
        const data = { ...input, createdAt: saved?.createdAt ?? new Date().toISOString() };
        tx.set(path, data);
        return { ...data, id };
      });
    },

    remove(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => tx.delete(`${collection(userId)}/${id}`));
    },
  };
}
