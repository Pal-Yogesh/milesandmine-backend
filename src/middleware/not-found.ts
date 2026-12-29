import type { RequestHandler } from 'express';

import { HttpError } from '../lib/http-error.js';

export const notFound: RequestHandler = () => {
  throw new HttpError(404, 'NOT_FOUND', 'This endpoint does not exist.');
};
