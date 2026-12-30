import { z } from 'zod';

import { THEMES } from './space.js';

export const answerSchema = z.object({
  /** The day the person was looking at, so a late answer cannot land on tomorrow's question. */
  date: z.iso.date(),
  text: z
    .string()
    .trim()
    .min(1, 'Write an answer or skip.')
    .max(1000, 'Use 1,000 characters or fewer.')
    .nullable(),
});

export const dateSchema = z.object({
  title: z.string().trim().min(1, 'Add a title.').max(60, 'Use 60 characters or fewer.'),
  date: z.iso.date(),
  repeatsYearly: z.boolean(),
});

export const spaceSchema = z
  .object({
    /** Null removes the name. */
    name: z
      .string()
      .trim()
      .min(1, 'Add a name.')
      .max(30, 'Use 30 characters or fewer.')
      .nullable(),
    theme: z.enum(THEMES),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to change.');
