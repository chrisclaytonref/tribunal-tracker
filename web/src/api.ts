import type { ApiResponse, ErrorCode } from '../../shared/types';
import { SCRIPT_URL } from './config';
import { dropToken, getToken, refreshToken } from './auth';

export class ApiError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const UNREACHABLE = 'Could not reach the tribunal server. Try again.';
const BUSY = 'The sheet is busy. Try again in a moment.';
const signedOutListeners = new Set<() => void>();
let sessionActive = false;

/** App subscribes here to ask the person to sign in again after an unauthenticated response. */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => { signedOutListeners.delete(listener); };
}

/** App marks when a user is signed in, so an expired token is renewed and the call retried. */
export function setSessionActive(active: boolean): void {
  sessionActive = active;
}

async function post<T>(action: string, payload: unknown): Promise<ApiResponse<T>> {
  let res: ApiResponse<T>;
  try {
    const r = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: getToken(), action, payload }),
      redirect: 'follow',
    });
    res = JSON.parse(await r.text()) as ApiResponse<T>;
  } catch {
    throw new ApiError('validation', UNREACHABLE);
  }
  if (!res || typeof res !== 'object' || typeof res.ok !== 'boolean') throw new ApiError('validation', UNREACHABLE);
  return res;
}

export async function call<T>(action: string, payload?: unknown): Promise<T> {
  let res = await post<T>(action, payload);
  // Expired token while signed in: get a fresh one quietly and retry once.
  if (!res.ok && res.error.code === 'unauthenticated' && sessionActive && (await refreshToken())) {
    res = await post<T>(action, payload);
  }
  if (res.ok) return res.data;
  if (res.error.code === 'unauthenticated') {
    dropToken(); // auto-select stays on; only an explicit sign-out disables it
    signedOutListeners.forEach((l) => l());
  }
  if (res.error.code === 'busy') throw new ApiError('busy', BUSY);
  throw new ApiError(res.error.code, res.error.message);
}
