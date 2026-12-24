import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CONTENT_CATALOG } from '../common/tokens.js';

import { createContentCatalog } from './catalog.js';
import { MemberContentController, PublicContentController } from './content.controllers.js';

@Module({
  imports: [AuthModule],
  controllers: [PublicContentController, MemberContentController],
  providers: [{ provide: CONTENT_CATALOG, useFactory: () => createContentCatalog() }],
})
export class ContentModule {}
