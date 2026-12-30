import { createApp } from './app.js';
import { env } from './config/env.js';
import { createFirestoreDocuments } from './lib/documents.js';
import { firebaseMessaging, firestore } from './lib/firebase.js';
import { logger } from './lib/logger.js';
import { createFirebaseSendPush } from './lib/send-push.js';
import { verifyFirebaseToken } from './lib/verify-firebase-token.js';
import { createFirestorePairingStore } from './modules/pairing/pairing.firestore.js';
import { createFirestoreUserRepository } from './modules/users/users.repository.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp({
  verifyToken: verifyFirebaseToken,
  users: createFirestoreUserRepository(firestore),
  pairing: createFirestorePairingStore(firestore),
  documents: createFirestoreDocuments(firestore),
  sendPush: createFirebaseSendPush(firebaseMessaging),
});

const server = app.listen(env.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'API failed to start');
    process.exit(1);
  }
  logger.info(`API listening on port ${env.PORT}`);
});

/** Lets in-flight requests finish so a deploy does not drop them. */
function shutdown(signal: NodeJS.Signals) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
