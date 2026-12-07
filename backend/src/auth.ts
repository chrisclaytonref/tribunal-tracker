import type { UserRecord } from '../../shared/types';

/** Returns the tokeninfo JSON, or null on an HTTP error. */
export type TokenInfoFetcher = (idToken: string) => Record<string, string> | null;

export function verifyIdToken(
  idToken: string, clientId: string, fetchInfo: TokenInfoFetcher, nowSec: number,
): string | null {
  if (!idToken || !clientId) return null;
  let info: Record<string, string> | null;
  try {
    info = fetchInfo(idToken);
  } catch {
    return null;
  }
  if (!info) return null;
  if (info.aud !== clientId) return null;
  if (String(info.email_verified) !== 'true') return null;
  if (!(Number(info.exp) > nowSec)) return null;
  const email = typeof info.email === 'string' ? info.email.trim().toLowerCase() : '';
  return email || null;
}

export function findActiveUser(users: UserRecord[], email: string): UserRecord | null {
  const want = email.trim().toLowerCase();
  return users.find((u) => u.active && u.email.trim().toLowerCase() === want) ?? null;
}
