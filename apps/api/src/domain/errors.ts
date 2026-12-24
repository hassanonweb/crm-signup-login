/**
 * Errors the HTTP layer knows how to turn into responses.
 * Anything else is treated as an unexpected 500 and its details are never sent to the client.
 */
export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly code: string;

  constructor(
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly status = 422;
  readonly code = 'VALIDATION_FAILED';
}

export class ConflictError extends AppError {
  readonly status = 409;
  readonly code = 'CONFLICT';
}

export class AuthenticationError extends AppError {
  readonly status = 401;
  readonly code = 'AUTHENTICATION_REQUIRED';
}

export class InvalidCredentialsError extends AppError {
  readonly status = 401;
  readonly code = 'INVALID_CREDENTIALS';

  constructor() {
    super('Email or password is incorrect.');
  }
}

export class MembershipRequiredError extends AppError {
  readonly status = 403;
  readonly code = 'MEMBERSHIP_REQUIRED';

  constructor() {
    super('An active membership is required to view this content.');
  }
}

export class InvalidResetTokenError extends AppError {
  readonly status = 400;
  readonly code = 'INVALID_RESET_TOKEN';

  constructor() {
    super('This reset link is invalid or has expired. Please request a new one.');
  }
}

export class NotFoundError extends AppError {
  readonly status = 404;
  readonly code = 'NOT_FOUND';
}

/** The CRM could not be reached or rejected the request. Safe to show a generic retry message. */
export class CrmUnavailableError extends AppError {
  readonly status = 502;
  readonly code = 'CRM_UNAVAILABLE';

  constructor(
    readonly upstreamStatus: number | undefined,
    options?: { cause?: unknown },
  ) {
    super("We couldn't save your details right now. Please try again in a moment.");
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}
