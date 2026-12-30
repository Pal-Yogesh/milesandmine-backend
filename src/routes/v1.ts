import { Router } from 'express';

import type { Documents } from '../lib/documents.js';
import type { SendPush } from '../lib/send-push.js';
import { createAuthenticate, type VerifyToken } from '../middleware/authenticate.js';
import { createUserRateLimit } from '../middleware/rate-limit.js';
import { createCareNotesRouter } from '../modules/care-notes/care-notes.routes.js';
import { createCheckInsRouter } from '../modules/check-ins/check-ins.routes.js';
import { createCoupleRouter } from '../modules/couple/couple.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import { createMessagesRouter } from '../modules/messages/messages.routes.js';
import { createNotificationsRouter } from '../modules/notifications/notifications.routes.js';
import { createNotificationsService } from '../modules/notifications/notifications.service.js';
import { createPairingRouter } from '../modules/pairing/pairing.routes.js';
import type { PairingStore } from '../modules/pairing/pairing.store.js';
import type { UserRepository } from '../modules/users/users.repository.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import { createWritingRouter } from '../modules/writing/writing.routes.js';

/** External services the API needs. Tests pass in-memory versions. */
export type Dependencies = {
  verifyToken: VerifyToken;
  users: UserRepository;
  pairing: PairingStore;
  documents: Documents;
  sendPush: SendPush;
};

/** Mount each feature module here. Breaking changes go in a v2 router. */
export function createV1Router({
  verifyToken,
  users,
  pairing,
  documents,
  sendPush,
}: Dependencies) {
  const router = Router();
  const authenticate = Router().use(createAuthenticate(verifyToken), createUserRateLimit());
  const notifications = createNotificationsService(documents, sendPush);

  router.use('/health', healthRouter);
  router.use('/users', createUsersRouter(authenticate, users));
  router.use('/pairing', createPairingRouter(authenticate, pairing));
  router.use('/check-ins', createCheckInsRouter(authenticate, documents));
  router.use('/writing', createWritingRouter(authenticate, documents));
  router.use('/notifications', createNotificationsRouter(authenticate, notifications));
  router.use('/couple/messages', createMessagesRouter(authenticate, documents, notifications));
  router.use('/couple/care-notes', createCareNotesRouter(authenticate, documents, notifications));
  router.use('/couple', createCoupleRouter(authenticate, documents));

  return router;
}
