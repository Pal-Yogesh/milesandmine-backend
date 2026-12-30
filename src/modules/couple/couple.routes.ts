import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { Documents } from '../../lib/documents.js';
import { getUserId } from '../../middleware/authenticate.js';
import { answerSchema, dateSchema, spaceSchema } from './couple.schema.js';
import { createDailyQuestionService } from './daily-question.service.js';
import { createDatesService } from './dates.service.js';
import { createSpaceService } from './space.service.js';

const paramsSchema = z.object({ id: z.uuid() });

/** The shared space. Every service call checks membership first. */
export function createCoupleRouter(authenticate: RequestHandler, documents: Documents) {
  const router = Router();
  const question = createDailyQuestionService(documents);
  const dates = createDatesService(documents);
  const space = createSpaceService(documents);

  router.use(authenticate);

  router.patch('/space', async (req, res) => {
    const changes = spaceSchema.parse(req.body);
    res.json({ data: await space.update(getUserId(res), changes) });
  });

  router.get('/question', async (_req, res) => {
    res.json({ data: await question.get(getUserId(res)) });
  });

  router.put('/question', async (req, res) => {
    const { date, text } = answerSchema.parse(req.body);
    await question.answer(getUserId(res), date, text);
    res.json({ data: await question.get(getUserId(res)) });
  });

  router.get('/dates', async (_req, res) => {
    res.json({ data: await dates.list(getUserId(res)) });
  });

  router.post('/dates', async (req, res) => {
    const input = dateSchema.parse(req.body);
    res.status(201).json({ data: await dates.create(getUserId(res), input) });
  });

  router.delete('/dates/:id', async (req, res) => {
    const { id } = paramsSchema.parse(req.params);
    await dates.remove(getUserId(res), id);
    res.json({ data: null });
  });

  return router;
}
