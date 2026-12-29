import { z } from 'zod';

/** Journal pages and letters that are never sent. Each kind has its own collection. */
export const kindSchema = z.enum(['journal', 'letters']);

const textSchema = z
  .string()
  .trim()
  .min(1, 'Write something first.')
  .max(10_000, 'Use 10,000 characters or fewer.');

export const createEntrySchema = z.object({
  text: textSchema,
  /** The suggestion the person was answering, if any. */
  prompt: z.string().trim().max(200).default(''),
});

export const updateEntrySchema = z.object({ text: textSchema });

export type Kind = z.infer<typeof kindSchema>;

export type Entry = z.infer<typeof createEntrySchema> & {
  id: string;
  createdAt: string;
  updatedAt: string;
};
