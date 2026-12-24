import type { NestApplicationOptions } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { requestContext } from './common/request-context.js';
import { CONFIG, LOGGER } from './common/tokens.js';
import type { Config } from './config/env.js';
import type { Logger } from './lib/logger.js';

/** The body parsers are added in setupApp instead, after request logging and with a size limit. */
export const APP_OPTIONS = { bodyParser: false } satisfies NestApplicationOptions;

/** App-wide middleware, in order. Shared by main.ts and the tests so both run the same app. */
export function setupApp(app: NestExpressApplication): void {
  const config = app.get<Config>(CONFIG);

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);

  app.use(requestContext(app.get<Logger>(LOGGER)));
  app.use(helmet());
  app.useBodyParser('json', { limit: '10kb' });
  app.useBodyParser('urlencoded', { extended: false, limit: '10kb' });
  app.use(cookieParser());
}
