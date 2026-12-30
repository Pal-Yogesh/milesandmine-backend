import type { NotificationSettings } from './notifications.schema.js';

/** Includes the start and leaves out the end. A range may run past midnight. */
export function isQuiet({ quietHours, timeZone }: NotificationSettings, now: Date): boolean {
  if (!quietHours) return false;

  const { start, end } = quietHours;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);

  return start <= end ? time >= start && time < end : time >= start || time < end;
}
