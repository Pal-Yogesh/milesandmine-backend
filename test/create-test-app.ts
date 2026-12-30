import { createApp } from '../src/app.js';
import type { SendPush } from '../src/lib/send-push.js';
import { createMemoryStores } from './memory-stores.js';

/** The app with in-memory data. The token `token-<id>` signs in as `<id>`. */
export function createTestApp(sendPush: SendPush = async () => []) {
  const { users, pairing, documents } = createMemoryStores();

  return createApp({
    verifyToken: async (token) => /^token-(.+)$/.exec(token)?.[1] ?? null,
    users,
    pairing,
    documents,
    sendPush,
  });
}
