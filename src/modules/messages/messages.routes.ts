import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { logger } from '../../lib/logger.js';
import { getUserId } from '../../middleware/authenticate.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { editSchema, reactionSchema, sendSchema } from './messages.schema.js';
import { createMessagesService } from './messages.service.js';

const paramsSchema = z.object({ id: z.uuid() });

export function createMessagesRouter(
  authenticate: RequestHandler,
  documents: Documents,
  notifications: NotificationsService,
) {
  const router = Router();
  const service = createMessagesService(documents);

  router.use(authenticate);

  router.post('/', async (req, res) => {
    const userId = getUserId(res);
    const { message, partnerId, isNew } = await service.send(userId, sendSchema.parse(req.body));
    res.status(isNew ? 201 : 200).json({ data: message });

    // The message is already saved, so a failed push must not look like a failed send.
    if (isNew && message.text) {
      notifications
        .notify({ kind: 'message', senderId: userId, recipientId: partnerId, text: message.text })
        .catch((error: unknown) => logger.error({ err: error }, 'Push notification failed'));
    }
  });

  router.patch('/:id', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.edit(getUserId(res), id, editSchema.parse(req.body).text);
    res.json({ data: null });
  });

  router.delete('/:id', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.remove(getUserId(res), id);
    res.json({ data: null });
  });

  router.put('/:id/reaction', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.react(getUserId(res), id, reactionSchema.parse(req.body).reaction);
    res.json({ data: null });
  });

  return router;
}
