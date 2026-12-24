import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

import { parseWith } from '../domain/submission.js';

/** Validates a request body against a Zod schema: @Body(new ZodValidationPipe(schema)). */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    return parseWith(this.schema, value);
  }
}
