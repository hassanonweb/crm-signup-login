import type { ErrorRequestHandler, RequestHandler } from 'express';

import { AppError, CrmUnavailableError, NotFoundError } from '../../domain/errors.js';
import type { Logger } from '../../lib/logger.js';

interface BodyParserError {
  type: string;
  status: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return typeof error === 'object' && error !== null && 'type' in error && 'status' in error;
}

export const notFound: RequestHandler = () => {
  throw new NotFoundError('Not found.');
};

/** One response shape for every error: { error: { code, message, ...details } }. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, _next) => {
    if (error instanceof AppError) {
      if (error instanceof CrmUnavailableError) {
        logger.error(
          { err: error.cause, upstreamStatus: error.upstreamStatus, path: req.path },
          'CRM request failed',
        );
      }
      res.status(error.status).json({
        error: { code: error.code, message: error.message, ...error.details },
      });
      return;
    }

    if (isBodyParserError(error)) {
      const tooLarge = error.type === 'entity.too.large';
      res.status(tooLarge ? 413 : 400).json({
        error: {
          code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'MALFORMED_BODY',
          message: tooLarge
            ? 'The request body is too large.'
            : 'The request body could not be read.',
        },
      });
      return;
    }

    logger.error({ err: error, path: req.path }, 'Unhandled error');
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
    });
  };
}
