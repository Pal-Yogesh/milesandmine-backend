import { z } from 'zod';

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

export type CheckIn = z.infer<typeof checkInSchema> & { id: string; createdAt: string };
