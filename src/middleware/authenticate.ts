import type { RequestHandler, Response } from 'express';

import { HttpError } from '../lib/http-error.js';

/** Resolves to the user's ID, or null when the token is not valid. Rejects on outages. */
export type VerifyToken = (token: string) => Promise<string | null>;

const BEARER = /^Bearer (\S+)$/i;

export function createAuthenticate(verifyToken: VerifyToken): RequestHandler {
  return async (req, res, next) => {
    const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
    const userId = token ? await verifyToken(token) : null;

    if (!userId) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in again.');
    }

    res.locals.userId = userId;
    next();
  };
}

/** The signed-in user. Only call this in routes behind `authenticate`. */
export function getUserId(res: Response): string {
  return res.locals.userId as string;
}
