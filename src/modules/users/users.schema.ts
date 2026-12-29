import { z } from 'zod';

export const createProfileSchema = z.object({
  dateOfBirth: z.iso.date().refine((value) => value >= '1900-01-01', 'Enter a real date.'),
});

/** What the person wants help with. It shapes their private space and is never shown to a partner. */
export const focusSchema = z.enum(['couple', 'breakup', 'one-sided']);

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(40, 'Use 40 characters or fewer.')
  .regex(/^\P{Cc}*$/u, 'Use letters, numbers and symbols only.');

export const updateProfileSchema = z
  .object({ focus: focusSchema.optional(), displayName: displayNameSchema.optional() })
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to update.');
