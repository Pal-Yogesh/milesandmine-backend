import { z } from 'zod';

export const careNoteSchema = z.object({
  /** Chosen by the app, so trying again after a lost answer does not share it twice. */
  id: z.uuid(),
  text: z.string().trim().min(1, 'Write a few words first.').max(200, 'Use 200 characters or fewer.'),
  gesture: z.enum(['hug', 'call', 'quiet', 'drink']).nullable().default(null),
  hours: z.union([z.literal(3), z.literal(12), z.literal(24), z.literal(72)]),
});

export type CareNote = Pick<z.infer<typeof careNoteSchema>, 'id' | 'text' | 'gesture'> & {
  createdAt: string;
  expiresAt: string;
  /** When the partner's app first showed it. */
  seenAt: string | null;
};

/** What each partner has shared, while it lasts. */
export type CareNotes = { mine: CareNote | null; theirs: CareNote | null };
