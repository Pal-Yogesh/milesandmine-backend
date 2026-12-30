import { Router, type RequestHandler } from 'express';

import { getUserId } from '../../middleware/authenticate.js';
import { deviceSchema, settingsChangesSchema } from './notifications.schema.js';
import type { NotificationsService } from './notifications.service.js';

export function createNotificationsRouter(
  authenticate: RequestHandler,
  service: NotificationsService,
) {
  const router = Router();

  router.use(authenticate);

  router.get('/settings', async (_req, res) => {
    res.json({ data: await service.getSettings(getUserId(res)) });
  });

  router.patch('/settings', async (req, res) => {
    const changes = settingsChangesSchema.parse(req.body);
    res.json({ data: await service.updateSettings(getUserId(res), changes) });
  });

  router.put('/device', async (req, res) => {
    await service.addDevice(getUserId(res), deviceSchema.parse(req.body).token);
    res.json({ data: null });
  });

  router.delete('/device', async (req, res) => {
    await service.removeDevice(getUserId(res), deviceSchema.parse(req.body).token);
    res.json({ data: null });
  });

  return router;
}
