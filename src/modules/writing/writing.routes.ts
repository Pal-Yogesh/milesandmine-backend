import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { pageSchema } from '../../lib/pagination.js';
import { getUserId } from '../../middleware/authenticate.js';
import { createEntrySchema, kindSchema, updateEntrySchema } from './writing.schema.js';
import { createWritingService } from './writing.service.js';

const kindParams = z.object({ kind: kindSchema });
const entryParams = kindParams.extend({ id: z.uuid() });

export function createWritingRouter(authenticate: RequestHandler, documents: Documents) {
  const router = Router();
  const service = createWritingService(documents);

  router.use(authenticate);

  router.get('/:kind', async (req, res) => {
    const { kind } = kindParams.parse(req.params);
    const { before } = pageSchema.parse(req.query);
    res.json({ data: await service.list(getUserId(res), kind, before) });
  });

  router.post('/:kind', async (req, res) => {
    const { kind } = kindParams.parse(req.params);
    const input = createEntrySchema.parse(req.body);
    res.status(201).json({ data: await service.create(getUserId(res), kind, input) });
  });

  router.get('/:kind/:id', async (req, res) => {
    const { kind, id } = entryParams.parse(req.params);
    res.json({ data: await service.get(getUserId(res), kind, id) });
  });

  router.patch('/:kind/:id', async (req, res) => {
    const { kind, id } = entryParams.parse(req.params);
    const { text } = updateEntrySchema.parse(req.body);
    res.json({ data: await service.update(getUserId(res), kind, id, text) });
  });

  router.delete('/:kind/:id', async (req, res) => {
    const { kind, id } = entryParams.parse(req.params);
    await service.remove(getUserId(res), kind, id);
    res.json({ data: null });
  });

  return router;
}
