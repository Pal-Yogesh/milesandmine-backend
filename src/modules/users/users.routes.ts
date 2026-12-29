import { Router, type RequestHandler } from 'express';

import { createUsersController } from './users.controller.js';
import type { UserRepository } from './users.repository.js';
import { createUsersService } from './users.service.js';

export function createUsersRouter(authenticate: RequestHandler, users: UserRepository) {
  const router = Router();
  const controller = createUsersController(createUsersService(users));

  router.use(authenticate);
  router.get('/me', controller.getMe);
  router.put('/me', controller.putMe);
  router.patch('/me', controller.patchMe);

  return router;
}
