import type { z } from 'zod';

import type { Documents, DocumentTransaction } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import { requireMembership } from '../couple/membership.js';
import type { CareNote, CareNotes, careNoteSchema } from './care-notes.schema.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Each person has at most one care note, saved under their own id. A separate log
 * records when something was shared, seen or taken back, without the words.
 */
export function createCareNotesService(documents: Documents, now: () => Date = () => new Date()) {
  const notePath = (couplePath: string, ownerId: string) => `${couplePath}/careNotes/${ownerId}`;
  const logPath = (couplePath: string, id: string) => `${couplePath}/careNoteLog/${id}`;

  /** An expired note counts as gone, whatever the phone's clock says. */
  async function findActive(tx: DocumentTransaction, couplePath: string, ownerId: string) {
    const note = (await tx.get(notePath(couplePath, ownerId))) as CareNote | null;
    return note && note.expiresAt > now().toISOString() ? note : null;
  }

  return {
    get(userId: string): Promise<CareNotes> {
      return documents.read(async (tx) => {
        const { path, partnerId } = await requireMembership(tx, userId);
        return {
          mine: await findActive(tx, path, userId),
          theirs: await findActive(tx, path, partnerId),
        };
      });
    },

    /** Replaces an earlier note. `isNew` is false for a repeated attempt. */
    share(userId: string, { id, text, gesture, hours }: z.infer<typeof careNoteSchema>) {
      return documents.write(async (tx) => {
        const { path, partnerId } = await requireMembership(tx, userId);
        const current = await findActive(tx, path, userId);
        if (current?.id === id) return { note: current, partnerId, isNew: false };
        // A late second try must not bring back a note that was taken back or has expired.
        if (await tx.get(logPath(path, id))) {
          throw new HttpError(409, 'CARE_NOTE_ENDED', 'This care note has already ended.');
        }

        const createdAt = now();
        const note: CareNote = {
          id,
          text,
          gesture,
          createdAt: createdAt.toISOString(),
          expiresAt: new Date(createdAt.getTime() + hours * HOUR_MS).toISOString(),
          seenAt: null,
        };
        tx.set(notePath(path, userId), note);
        tx.set(logPath(path, id), {
          ownerId: userId,
          recipientId: partnerId,
          sharedAt: note.createdAt,
          expiresAt: note.expiresAt,
          seenAt: null,
          withdrawnAt: null,
        });
        return { note, partnerId, isNew: true };
      });
    },

    /** Removes the words for both. Does nothing if the note has already ended. */
    withdraw(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => {
        const { path } = await requireMembership(tx, userId);
        const note = await findActive(tx, path, userId);
        if (note?.id !== id) return;
        tx.delete(notePath(path, userId));
        tx.update(logPath(path, id), { withdrawnAt: now().toISOString() });
      });
    },

    /** The partner's app calls this when the note is on the screen. */
    markSeen(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => {
        const { path, partnerId } = await requireMembership(tx, userId);
        const note = await findActive(tx, path, partnerId);
        if (note?.id !== id || note.seenAt) return;
        const seenAt = now().toISOString();
        tx.update(notePath(path, partnerId), { seenAt });
        tx.update(logPath(path, id), { seenAt });
      });
    },
  };
}
