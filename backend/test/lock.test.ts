import { describe, expect, it, vi } from 'vitest';
import { runLocked } from '../src/lock';
import { ApiError } from '../src/errors';
import { handle, type RouterDeps } from '../src/router';
import { makePort, USER_EMAILS } from './fixtures';

describe('runLocked', () => {
  it('runs the function inside the lock and releases it', () => {
    const lock = { tryLock: vi.fn(() => true), releaseLock: vi.fn() };
    expect(runLocked(lock, () => 42)).toBe(42);
    expect(lock.tryLock).toHaveBeenCalledWith(10000);
    expect(lock.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('releases the lock when the function throws', () => {
    const lock = { tryLock: () => true, releaseLock: vi.fn() };
    expect(() => runLocked(lock, () => { throw new Error('boom'); })).toThrow('boom');
    expect(lock.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('a lock timeout is a busy error and the function never runs', () => {
    const lock = { tryLock: () => false, releaseLock: vi.fn() };
    const fn = vi.fn();
    let e: unknown;
    try { runLocked(lock, fn); } catch (x) { e = x; }
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('busy');
    expect((e as ApiError).message).toBe('The sheet is busy. Try again in a moment.');
    expect(fn).not.toHaveBeenCalled();
    expect(lock.releaseLock).not.toHaveBeenCalled();
  });

  it('the router passes the busy error to the client', () => {
    const deps: RouterDeps = {
      port: makePort(), clientId: 'cid', nowSec: 1_800_000_000,
      fetchInfo: () => ({ aud: 'cid', email: USER_EMAILS.tribunal, email_verified: 'true', exp: String(1_800_000_060) }),
      withLock: (fn) => runLocked({ tryLock: () => false, releaseLock: () => {} }, fn),
    };
    const r = handle(JSON.stringify({ token: 'ok', action: 'saveCase', payload: {} }), deps);
    expect(r).toEqual({ ok: false, error: { code: 'busy', message: 'The sheet is busy. Try again in a moment.' } });
  });
});
