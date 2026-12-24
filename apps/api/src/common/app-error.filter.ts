import {
  Catch,
  HttpException,
  HttpStatus,
  Inject,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { AppError, CrmUnavailableError } from '../domain/errors.js';
import type { Logger } from '../lib/logger.js';

import { LOGGER } from './tokens.js';

interface ErrorResponse {
  status: number;
  error: { code: string; message: string } & Record<string, unknown>;
}

/** One response shape for every error: { error: { code, message, ...details } }. */
@Catch()
export class AppErrorFilter implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const { status, error } = this.describe(exception, http.getRequest<Request>().path);
    http.getResponse<Response>().status(status).json({ error });
  }

  private describe(exception: unknown, path: string): ErrorResponse {
    if (exception instanceof AppError) {
      if (exception instanceof CrmUnavailableError) {
        this.logger.error(
          { err: exception.cause, upstreamStatus: exception.upstreamStatus, path },
          'CRM request failed',
        );
      }
      return {
        status: exception.status,
        error: { code: exception.code, message: exception.message, ...exception.details },
      };
    }

    // Raised by the framework: unknown routes, and bodies the parser refused.
    switch (frameworkStatus(exception)) {
      case HttpStatus.NOT_FOUND:
        return { status: 404, error: { code: 'NOT_FOUND', message: 'Not found.' } };
      case HttpStatus.PAYLOAD_TOO_LARGE:
        return {
          status: 413,
          error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
        };
      case undefined:
        break;
      default:
        return {
          status: 400,
          error: { code: 'MALFORMED_BODY', message: 'The request body could not be read.' },
        };
    }

    this.logger.error({ err: exception, path }, 'Unhandled error');
    return {
      status: 500,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
    };
  }
}

/** The 4xx status of a Nest or body-parser error, or undefined for anything unexpected. */
function frameworkStatus(exception: unknown): number | undefined {
  let status: unknown;
  if (exception instanceof HttpException) {
    status = exception.getStatus();
  } else if (typeof exception === 'object' && exception !== null) {
    if ('type' in exception && 'status' in exception) status = exception.status;
  }
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}
