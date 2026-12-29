import type { RequestHandler } from 'express';

import { getUserId } from '../../middleware/authenticate.js';
import { createProfileSchema, updateProfileSchema } from './users.schema.js';
import type { UsersService } from './users.service.js';

export function createUsersController(service: UsersService) {
  const getMe: RequestHandler = async (_req, res) => {
    res.json({ data: await service.getProfile(getUserId(res)) });
  };

  const putMe: RequestHandler = async (req, res) => {
    const { dateOfBirth } = createProfileSchema.parse(req.body);
    res.json({ data: await service.createProfile(getUserId(res), dateOfBirth) });
  };

  const patchMe: RequestHandler = async (req, res) => {
    const changes = updateProfileSchema.parse(req.body);
    res.json({ data: await service.updateProfile(getUserId(res), changes) });
  };

  return { getMe, putMe, patchMe };
}
