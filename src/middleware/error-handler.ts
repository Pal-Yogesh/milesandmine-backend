import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

import { HttpError } from '../lib/http-error.js';

/** Errors raised by Express's own body parser carry a 4xx status and a `type`. */
function isBodyParserError(error: unknown): error is Error & { status: number } {
  return (
    error instanceof Error &&
    'type' in error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status < 500
  );
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? 'The request is not valid.';
    return new HttpError(400, 'VALIDATION_FAILED', message);
  }
  if (isBodyParserError(error)) {
    return new HttpError(error.status, 'INVALID_BODY', 'The request body could not be read.');
  }
  return new HttpError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
}

/** The only place that writes error responses. Express identifies it by its four arguments. */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const { status, code, message } = toHttpError(error);
  if (status >= 500) req.log.error({ err: error }, 'Unhandled request error');

  res.status(status).json({ error: { code, message } });
};
