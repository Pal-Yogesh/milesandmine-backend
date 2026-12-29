import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';

import { HttpError } from '../lib/http-error.js';
import { getUserId } from './authenticate.js';

const tooManyRequests: RequestHandler = (_req, _res, next) => {
  next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment.'));
};

/*
 * Counters live in this process's memory. Before running more than one
 * instance, pass a shared store (for example Redis) so limits apply globally.
 */

/** A high ceiling per address: mobile networks put many people behind the same one. */
export function createAddressRateLimit() {
  return rateLimit({
    windowMs: 60_000,
    limit: 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooManyRequests,
  });
}

/** The everyday limit, counted per signed-in person. */
export function createUserRateLimit() {
  return rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => getUserId(res),
    handler: tooManyRequests,
  });
}

/** Stops one account from guessing invite codes. Only failed attempts count. */
export function createCodeRateLimit() {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => getUserId(res),
    handler: (_req, _res, next) => {
      next(new HttpError(429, 'RATE_LIMITED', 'Too many tries. Wait 15 minutes and try again.'));
    },
  });
}
