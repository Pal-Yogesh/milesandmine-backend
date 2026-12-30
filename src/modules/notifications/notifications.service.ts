import { createHash } from 'node:crypto';

import type { Documents } from '../../lib/documents.js';
import type { SendPush } from '../../lib/send-push.js';
import { requireProfile } from '../users/require-profile.js';
import { DEFAULT_SETTINGS, type NotificationSettings } from './notifications.schema.js';
import { isQuiet } from './quiet-hours.js';

const MAX_DEVICES = 5;
const PREVIEW_LENGTH = 120;

/** What can cause a notification: its setting, the screen it opens and its neutral words. */
const KINDS = {
  message: { setting: 'messages', url: '/chat', hiddenText: 'New message' },
  careNote: { setting: 'careNotes', url: '/', hiddenText: 'New note' },
} as const;

type Device = { userId: string; token: string };

export function createNotificationsService(
  documents: Documents,
  sendPush: SendPush,
  now: () => Date = () => new Date(),
) {
  const settingsPath = (userId: string) => `users/${userId}/settings/notifications`;
  /** Lists the ids of one person's phones. The phone's own record says who uses it now. */
  const deviceListPath = (userId: string) => `users/${userId}/settings/devices`;
  const devicePath = (id: string) => `devices/${id}`;
  const toDeviceId = (token: string) => createHash('sha256').update(token).digest('hex');

  const toSettings = (data: object | null) =>
    ({ ...DEFAULT_SETTINGS, ...data }) as NotificationSettings;

  return {
    getSettings(userId: string): Promise<NotificationSettings> {
      return documents.read(async (tx) => toSettings(await tx.get(settingsPath(userId))));
    },

    updateSettings(
      userId: string,
      changes: Partial<NotificationSettings>,
    ): Promise<NotificationSettings> {
      return documents.write(async (tx) => {
        await requireProfile(tx, userId);
        const settings = { ...toSettings(await tx.get(settingsPath(userId))), ...changes };
        tx.set(settingsPath(userId), settings);
        return settings;
      });
    },

    /** Also moves a phone to the person who is signed in on it now. */
    addDevice(userId: string, token: string): Promise<void> {
      return documents.write(async (tx) => {
        await requireProfile(tx, userId);
        const id = toDeviceId(token);
        const ids = ((await tx.get(deviceListPath(userId)))?.ids ?? []) as string[];
        const recent = [id, ...ids.filter((other) => other !== id)];

        tx.set(devicePath(id), { userId, token });
        tx.set(deviceListPath(userId), { ids: recent.slice(0, MAX_DEVICES) });
        for (const old of recent.slice(MAX_DEVICES)) tx.delete(devicePath(old));
      });
    },

    removeDevice(userId: string, token: string): Promise<void> {
      return documents.write(async (tx) => {
        const id = toDeviceId(token);
        const device = (await tx.get(devicePath(id))) as Device | null;
        if (device?.userId === userId) tx.delete(devicePath(id));
      });
    },

    async notify(input: {
      kind: keyof typeof KINDS;
      senderId: string;
      recipientId: string;
      text: string;
    }): Promise<void> {
      const { senderId, recipientId, text } = input;
      const { setting, url, hiddenText } = KINDS[input.kind];

      const { settings, senderName, devices } = await documents.read(async (tx) => {
        const list = await tx.get(deviceListPath(recipientId));
        const ids = (list?.ids ?? []) as string[];
        const found = await Promise.all(ids.map((id) => tx.get(devicePath(id))));
        return {
          settings: toSettings(await tx.get(settingsPath(recipientId))),
          senderName: (await tx.get(`users/${senderId}`))?.displayName as string | undefined,
          devices: (found as (Device | null)[]).filter(
            (device): device is Device => device?.userId === recipientId,
          ),
        };
      });

      if (!settings[setting] || isQuiet(settings, now()) || devices.length === 0) return;

      const name = senderName ?? 'your partner';
      const expiredTokens = await sendPush(
        devices.map((device) => device.token),
        settings.showPreview
          ? { title: name, body: text.slice(0, PREVIEW_LENGTH), url }
          : { title: 'Miles & Mine', body: `${hiddenText} from ${name}`, url },
      );
      await Promise.all(expiredTokens.map((token) => this.removeDevice(recipientId, token)));
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
