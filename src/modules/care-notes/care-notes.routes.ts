import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { logger } from '../../lib/logger.js';
import { getUserId } from '../../middleware/authenticate.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { careNoteSchema } from './care-notes.schema.js';
import { createCareNotesService } from './care-notes.service.js';

const paramsSchema = z.object({ id: z.uuid() });

export function createCareNotesRouter(
  authenticate: RequestHandler,
  documents: Documents,
  notifications: NotificationsService,
) {
  const router = Router();
  const service = createCareNotesService(documents);

  router.use(authenticate);

  router.get('/', async (_req, res) => {
    res.json({ data: await service.get(getUserId(res)) });
  });

  router.post('/', async (req, res) => {
    const userId = getUserId(res);
    const { note, partnerId, isNew } = await service.share(userId, careNoteSchema.parse(req.body));
    res.status(isNew ? 201 : 200).json({ data: note });

    // The note is already shared, so a failed push must not look like a failure.
    if (isNew) {
      notifications
        .notify({ kind: 'careNote', senderId: userId, recipientId: partnerId, text: note.text })
        .catch((error: unknown) => logger.error({ err: error }, 'Push notification failed'));
    }
  });

  router.post('/:id/revoke', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.withdraw(getUserId(res), id);
    res.json({ data: null });
  });

  router.post('/:id/seen', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.markSeen(getUserId(res), id);
    res.json({ data: null });
  });

  return router;
}
