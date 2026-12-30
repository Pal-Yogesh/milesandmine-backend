import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { getUserId } from '../../middleware/authenticate.js';
import { listSchema, newCheckInSchema } from './check-ins.schema.js';
import { createCheckInsService } from './check-ins.service.js';

const paramsSchema = z.object({ id: z.uuid() });

export function createCheckInsRouter(authenticate: RequestHandler, documents: Documents) {
  const router = Router();
  const service = createCheckInsService(documents);

  router.use(authenticate);

  router.get('/', async (req, res) => {
    const options = listSchema.parse(req.query);
    res.json({ data: await service.list(getUserId(res), options) });
  });

  router.get('/:id', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    res.json({ data: await service.get(getUserId(res), id) });
  });

  router.post('/', async (req, res) => {
    const input = newCheckInSchema.parse(req.body);
    res.status(201).json({ data: await service.create(getUserId(res), input) });
  });

  router.delete('/:id', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await service.remove(getUserId(res), id);
    res.json({ data: null });
  });

  return router;
}
