import { describe, expect, it } from 'vitest';
import { findActiveUser, verifyIdToken } from '../src/auth';
import type { UserRecord } from '../../shared/types';

const NOW = 1_800_000_000;
const good = { aud: 'client-1', email: 'Ann@X.com', email_verified: 'true', exp: String(NOW + 600) };

describe('verifyIdToken', () => {
  it('accepts a valid token and returns the email', () => {
    expect(verifyIdToken('t', 'client-1', () => good, NOW)).toBe('ann@x.com');
  });
  it('rejects wrong aud', () => {
    expect(verifyIdToken('t', 'other', () => good, NOW)).toBeNull();
  });
  it('rejects expired', () => {
    expect(verifyIdToken('t', 'client-1', () => ({ ...good, exp: String(NOW - 1) }), NOW)).toBeNull();
  });
  it('rejects unverified email', () => {
    expect(verifyIdToken('t', 'client-1', () => ({ ...good, email_verified: 'false' }), NOW)).toBeNull();
  });
  it('rejects a null fetch', () => {
    expect(verifyIdToken('t', 'client-1', () => null, NOW)).toBeNull();
  });
});

describe('findActiveUser', () => {
  const u = (email: string, active: boolean): UserRecord => ({ row: 2, email, name: 'N', role: 'Admin', active });
  it('matches case-insensitively', () => {
    expect(findActiveUser([u('ann@x.com', true)], 'Ann@X.com')?.email).toBe('ann@x.com');
  });
  it('ignores inactive users', () => {
    expect(findActiveUser([u('ann@x.com', false)], 'ann@x.com')).toBeNull();
  });
});
