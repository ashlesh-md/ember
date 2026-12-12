export type AppErrorCode = 'network' | 'server' | 'not_found' | 'invalid' | 'unknown';

/**
 * The only error type that crosses layer boundaries. Data-layer failures
 * (fetch, JSON, storage) are mapped to this, so the UI never handles
 * transport-specific exceptions.
 */
export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
