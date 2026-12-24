import type { LoggerService } from '@nestjs/common';

import type { Logger } from '../lib/logger.js';

/** Sends Nest's own log lines through pino, so all output is one JSON stream. */
export class NestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  // Nest's per-module startup lines are only useful when debugging.
  log(message: unknown, ...rest: unknown[]): void {
    this.logger.debug({ rest }, String(message));
  }

  warn(message: unknown, ...rest: unknown[]): void {
    this.logger.warn({ rest }, String(message));
  }

  error(message: unknown, ...rest: unknown[]): void {
    this.logger.error({ rest }, String(message));
  }
}
