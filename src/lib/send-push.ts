import type { Messaging } from 'firebase-admin/messaging';

export type Push = {
  title: string;
  body: string;
  /** The screen that opens when the notification is tapped. */
  url: string;
};

/** Sends to every token and returns the ones that no longer work. */
export type SendPush = (tokens: string[], push: Push) => Promise<string[]>;

/** Must match the channel the app creates. */
const ANDROID_CHANNEL = 'messages';

const EXPIRED_TOKEN_CODE = 'messaging/registration-token-not-registered';

export function createFirebaseSendPush(messaging: Messaging): SendPush {
  return async (tokens, { title, body, url }) => {
    const { responses } = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: { url },
      android: {
        priority: 'high',
        // The same tag replaces the last notification instead of piling them up.
        notification: { channelId: ANDROID_CHANNEL, tag: url, visibility: 'private' },
      },
    });
    return tokens.filter((_, index) => responses[index]?.error?.code === EXPIRED_TOKEN_CODE);
  };
}
