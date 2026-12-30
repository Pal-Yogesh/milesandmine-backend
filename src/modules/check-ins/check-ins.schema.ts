import { z } from 'zod';

import { pageSchema } from '../../lib/pagination.js';

export const checkInSchema = z.object({
  feeling: z.enum([
    'calm',
    'happy',
    'grateful',
    'hopeful',
    'relieved',
    'lonely',
    'anxious',
    'sad',
    'angry',
    'confused',
  ]),
  intensity: z.int().min(1).max(5),
  need: z.enum(['listening', 'space', 'rest', 'company', 'movement', 'writing', 'unsure']),
  note: z.string().trim().max(1000, 'Use 1,000 characters or fewer.').default(''),
});

/** The app chooses the id, so trying again after a lost answer does not save it twice. */
export const newCheckInSchema = checkInSchema.extend({ id: z.uuid().optional() });

/** With `from`, the list covers a period such as one month of the calendar. */
export const listSchema = pageSchema.extend({ from: z.iso.datetime().optional() });

export type CheckIn = z.infer<typeof checkInSchema> & { id: string; createdAt: string };
