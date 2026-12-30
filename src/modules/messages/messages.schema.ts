import { z } from 'zod';

import { checkInSchema } from '../check-ins/check-ins.schema.js';

export const REACTIONS = ['❤️', '😂', '🥹', '👍', '🫂'] as const;

/** Pictures the app draws itself. `text` says the same in words, for notifications and older apps. */
export const STICKERS = [
  'hug',
  'kiss',
  'love',
  'miss-you',
  'good-morning',
  'good-night',
] as const;

/** The flower on a thank-you card. */
export const FLOWERS = ['rose', 'sunflower', 'tulip', 'daisy'] as const;

const text = z
  .string()
  .trim()
  .min(1, 'Write a message.')
  .max(2000, 'Use 2,000 characters or fewer.');

/** A copy of a check-in, with only the parts its author chose to share. */
const sharedFeelingSchema = checkInSchema.pick({ feeling: true, intensity: true }).extend({
  need: checkInSchema.shape.need.nullable(),
  note: z.string().trim().min(1).max(1000).nullable(),
});

/** The app chooses the id, so sending again after a lost connection cannot create a copy. */
export const sendSchema = z.object({
  id: z.uuid(),
  text,
  sticker: z.enum(STICKERS).nullable().default(null),
  feeling: sharedFeelingSchema.nullable().default(null),
  /** Written with "Understand me". The app shows it as a card with gentle replies. */
  isNote: z.boolean().default(false),
  /** Makes it a thank-you card. */
  flower: z.enum(FLOWERS).nullable().default(null),
});

export const editSchema = z.object({ text });

/** Null removes the reaction. */
export const reactionSchema = z.object({ reaction: z.enum(REACTIONS).nullable() });

export type Message = {
  authorId: string;
  /** Null once the author has deleted it. */
  text: string | null;
  sticker: (typeof STICKERS)[number] | null;
  feeling: z.infer<typeof sharedFeelingSchema> | null;
  isNote: boolean;
  flower: (typeof FLOWERS)[number] | null;
  createdAt: string;
  editedAt: string | null;
  /** One reaction per person, by user id. */
  reactions: Record<string, (typeof REACTIONS)[number]>;
};
