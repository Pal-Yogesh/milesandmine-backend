import { z } from 'zod';

import { CODE_LENGTH, normalizeInviteCode } from './invite-code.js';

export const inviteCodeSchema = z.object({
  code: z
    .string()
    .max(40)
    .transform(normalizeInviteCode)
    .refine((code) => code.length === CODE_LENGTH, `Enter all ${CODE_LENGTH} characters.`),
});
