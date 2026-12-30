import type { z } from 'zod';

import type { Documents, DocumentTransaction } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import { requireMembership } from '../couple/membership.js';
import type { Message, reactionSchema, sendSchema } from './messages.schema.js';

type Reaction = z.infer<typeof reactionSchema>['reaction'];

const messageNotFound = () =>
  new HttpError(404, 'MESSAGE_NOT_FOUND', 'This message is no longer available.');

/**
 * Every change to the chat goes through here. The app reads messages live from
 * Firestore, where `firestore.rules` lets only the two members in.
 */
export function createMessagesService(
  documents: Documents,
  now: () => Date = () => new Date(),
) {
  async function requireMessage(tx: DocumentTransaction, userId: string, id: string) {
    const { path: couplePath } = await requireMembership(tx, userId);
    const path = `${couplePath}/messages/${id}`;
    const message = (await tx.get(path)) as Message | null;
    if (!message || message.text === null) throw messageNotFound();
    return { path, message };
  }

  async function requireOwnMessage(tx: DocumentTransaction, userId: string, id: string) {
    const found = await requireMessage(tx, userId, id);
    if (found.message.authorId !== userId) {
      throw new HttpError(403, 'NOT_YOUR_MESSAGE', 'You can only change your own messages.');
    }
    return found;
  }

  return {
    /** `isNew` is false when the same message was already saved by an earlier attempt. */
    send(
      userId: string,
      { id, text, sticker, feeling, isNote, flower }: z.infer<typeof sendSchema>,
    ) {
      return documents.write(async (tx) => {
        const { path: couplePath, partnerId } = await requireMembership(tx, userId);
        const path = `${couplePath}/messages/${id}`;
        const existing = (await tx.get(path)) as Message | null;

        if (existing && existing.authorId !== userId) throw messageNotFound();
        if (existing) return { message: { ...existing, id }, partnerId, isNew: false };

        const message: Message = {
          authorId: userId,
          text,
          sticker,
          feeling,
          isNote,
          flower,
          createdAt: now().toISOString(),
          editedAt: null,
          reactions: {},
        };
        tx.set(path, message);
        return { message: { ...message, id }, partnerId, isNew: true };
      });
    },

    edit(userId: string, id: string, text: string): Promise<void> {
      return documents.write(async (tx) => {
        const { path } = await requireOwnMessage(tx, userId, id);
        tx.update(path, { text, sticker: null, feeling: null, editedAt: now().toISOString() });
      });
    },

    /** Removes the words and keeps an empty place, so both phones show the same history. */
    remove(userId: string, id: string): Promise<void> {
      return documents.write(async (tx) => {
        const { path } = await requireOwnMessage(tx, userId, id);
        tx.update(path, {
          text: null,
          sticker: null,
          feeling: null,
          isNote: false,
          flower: null,
          reactions: {},
        });
      });
    },

    react(userId: string, id: string, reaction: Reaction): Promise<void> {
      return documents.write(async (tx) => {
        const { path, message } = await requireMessage(tx, userId, id);
        const { [userId]: _previous, ...others } = message.reactions;
        tx.update(path, { reactions: reaction ? { ...others, [userId]: reaction } : others });
      });
    },
  };
}
