import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 22:00.');

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const settingsSchema = z.object({
  messages: z.boolean(),
  careNotes: z.boolean(),
  /** Off by default: other people may see the lock screen. */
  showPreview: z.boolean(),
  quietHours: z.object({ start: time, end: time }).nullable(),
  timeZone: z.string().max(60).refine(isTimeZone, 'Unknown time zone.'),
});

export const settingsChangesSchema = settingsSchema.partial();

export const deviceSchema = z.object({ token: z.string().min(1).max(4096) });

export type NotificationSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: NotificationSettings = {
  messages: true,
  careNotes: true,
  showPreview: false,
  quietHours: null,
  timeZone: 'Asia/Kolkata',
};
