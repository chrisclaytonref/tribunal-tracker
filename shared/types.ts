export type Role = 'Admin' | 'Tribunal' | 'Supervisor';

export type ErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'no_slots'
  | 'confirm_needed';

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } };
