import { Router, type RequestHandler } from 'express';

import { createCodeRateLimit } from '../../middleware/rate-limit.js';
import { createPairingController } from './pairing.controller.js';
import { createPairingService } from './pairing.service.js';
import type { PairingStore } from './pairing.store.js';

/** Codes travel in the request body, never in the URL, so they stay out of request logs. */
export function createPairingRouter(authenticate: RequestHandler, store: PairingStore) {
  const router = Router();
  const controller = createPairingController(createPairingService(store));
  const codeRateLimit = createCodeRateLimit();

  router.use(authenticate);
  router.get('/', controller.getState);
  router.delete('/', controller.leave);
  router.post('/invite', controller.createInvite);
  router.delete('/invite', controller.cancelInvite);
  router.post('/invite/preview', codeRateLimit, controller.previewInvite);
  router.post('/invite/join', codeRateLimit, controller.joinInvite);
  router.post('/invite/confirm', controller.confirmInvite);

  return router;
}
