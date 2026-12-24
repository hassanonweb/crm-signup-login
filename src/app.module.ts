import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AuthModule } from './auth/auth.module.js';
import { CaptureModule } from './capture/capture.module.js';
import { AppErrorFilter } from './common/app-error.filter.js';
import { CoreModule } from './common/core.module.js';
import type { Config } from './config/env.js';
import { ContentModule } from './content/content.module.js';
import { HealthController } from './health.controller.js';

/**
 * The root module. Config is passed in, so nothing here reads the environment and the tests can
 * run the real app with their own settings and fakes.
 */
@Module({})
export class AppModule {
  static register(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [CoreModule.register(config), AuthModule, CaptureModule, ContentModule],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: AppErrorFilter }],
    };
  }
}
