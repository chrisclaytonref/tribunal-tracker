import type { ErrorCode } from '../../shared/types';

export class ApiError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}
