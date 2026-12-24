import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module.js';
import { APP_OPTIONS, setupApp } from './app.setup.js';
import { NestLogger } from './common/nest-logger.js';
import { LOGGER } from './common/tokens.js';
import { ConfigError, loadConfig, type Config } from './config/env.js';
import type { Logger } from './lib/logger.js';

function readConfig(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfig();
const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
  ...APP_OPTIONS,
  bufferLogs: true,
});
const logger = app.get<Logger>(LOGGER);
app.useLogger(new NestLogger(logger));
setupApp(app);
// On SIGTERM or SIGINT: stop taking requests, then close the store (see MembersModule).
app.enableShutdownHooks();

await app.listen(config.port);
logger.info({ port: config.port, env: config.env }, 'Server listening');
