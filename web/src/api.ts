import type { ApiResponse, ErrorCode } from '../../shared/types';
import { SCRIPT_URL } from './config';
import { getToken, signOut } from './auth';

export class ApiError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const UNREACHABLE = 'Could not reach the tribunal server. Try again.';
const signedOutListeners = new Set<() => void>();

/** App subscribes here to show the sign-in screen after an unauthenticated response. */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => { signedOutListeners.delete(listener); };
}

export async function call<T>(action: string, payload?: unknown): Promise<T> {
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
  if (res.ok) return res.data;
  if (res.error.code === 'unauthenticated') {
    signOut();
    signedOutListeners.forEach((l) => l());
  }
  throw new ApiError(res.error.code, res.error.message);
}
