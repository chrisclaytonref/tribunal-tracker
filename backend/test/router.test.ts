import { describe, expect, it } from 'vitest';
import { handle, type RouterDeps } from '../src/router';
import { makePort, USER_EMAILS } from './fixtures';
import type { Cell } from '../src/port';

const NOW = 1_800_000_000;
const deps = (email: string, port = makePort()): RouterDeps => ({
  port, clientId: 'cid', nowSec: NOW,
  fetchInfo: (t) => (t === 'bad' ? null : { aud: 'cid', email, email_verified: 'true', exp: String(NOW + 60) }),
  withLock: (fn) => fn(),
});
const call = (email: string, action: string, payload?: unknown, token = 'ok', port = makePort()) =>
  handle(JSON.stringify({ token, action, payload }), deps(email, port));
const code = (r: ReturnType<typeof handle>) => (r.ok ? null : r.error.code);

describe('router auth', () => {
  it('rejects a bad token', () => {
    expect(code(call(USER_EMAILS.admin, 'me', {}, 'bad'))).toBe('unauthenticated');
  });
  it('rejects malformed JSON and a missing token', () => {
    expect(code(handle('{nope', deps(USER_EMAILS.admin)))).toBe('unauthenticated');
    expect(code(handle(JSON.stringify({ action: 'me' }), deps(USER_EMAILS.admin)))).toBe('unauthenticated');
  });
  it('rejects an unknown email with no data', () => {
    const r = call('nobody@example.test', 'board');
    expect(r).toEqual({ ok: false, error: { code: 'unauthenticated', message: 'Sign in required' } });
  });
  it('rejects an inactive user', () => {
    const port = makePort({ tabs: { Users: [['Email', 'Name', 'Role', 'Active'], ['gone@example.test', 'Gone', 'Admin', false]] } });
    expect(code(call('gone@example.test', 'me', {}, 'ok', port))).toBe('unauthenticated');
  });
  it('matches email case-insensitively', () => {
    const port = makePort({ tabs: { Users: [['Email', 'Name', 'Role', 'Active'], ['ann@x.com', 'Ann', 'Admin', true] as Cell[]] } });
    const r = call('Ann@X.com', 'me', {}, 'ok', port);
    expect(r).toEqual({ ok: true, data: { email: 'ann@x.com', name: 'Ann', role: 'Admin' } });
  });
});

describe('router roles', () => {
  it('supervisor: board forbidden, supervisor ok', () => {
    expect(code(call(USER_EMAILS.supervisor, 'board'))).toBe('forbidden');
    expect(call(USER_EMAILS.supervisor, 'supervisor').ok).toBe(true);
  });
  it('tribunal: users forbidden, board ok', () => {
    expect(code(call(USER_EMAILS.tribunal, 'users'))).toBe('forbidden');
    expect(call(USER_EMAILS.tribunal, 'board').ok).toBe(true);
  });
  it('admin can list users', () => {
    expect(call(USER_EMAILS.admin, 'users').ok).toBe(true);
  });
  it('unknown action is validation', () => {
    expect(code(call(USER_EMAILS.admin, 'nope'))).toBe('validation');
    expect(code(call(USER_EMAILS.admin, 'constructor'))).toBe('validation');
  });
  it('write stubs run inside the lock and report not implemented', () => {
    let locked = 0;
    const d = deps(USER_EMAILS.admin);
    d.withLock = (fn) => { locked++; return fn(); };
    const r = handle(JSON.stringify({ token: 'ok', action: 'saveSuspension', payload: {} }), d);
    expect(locked).toBe(1);
    expect(r).toEqual({ ok: false, error: { code: 'validation', message: 'not implemented' } });
  });
});

describe('router reads', () => {
  it('suspensions returns rows and freeSlots', () => {
    const r = call(USER_EMAILS.tribunal, 'suspensions');
    expect(r.ok && Array.isArray((r.data as { rows: unknown[] }).rows)).toBe(true);
    expect(r.ok && typeof (r.data as { freeSlots: number }).freeSlots).toBe('number');
  });
  it('case returns detail, not_found for unknown id, validation for missing id', () => {
    const ok = call(USER_EMAILS.tribunal, 'case', { caseId: 'TC-001' });
    expect(ok.ok && (ok.data as { record: { caseId: string } }).record.caseId).toBe('TC-001');
    expect(code(call(USER_EMAILS.tribunal, 'case', { caseId: 'TC-999' }))).toBe('not_found');
    expect(code(call(USER_EMAILS.tribunal, 'case', {}))).toBe('validation');
  });
  it('unexpected errors become a generic message', () => {
    const port = makePort();
    port.readValues = () => { throw new Error('secret sheet data'); };
    const r = handle(JSON.stringify({ token: 'ok', action: 'me' }), deps(USER_EMAILS.admin, port));
    expect(r).toEqual({ ok: false, error: { code: 'validation', message: 'Something went wrong' } });
  });
});

describe('router saveCase', () => {
  it('runs inside the lock, rejects a malformed payload, and saves a valid one', () => {
    let locked = 0;
    const port = makePort();
    const d = deps(USER_EMAILS.tribunal, port);
    d.withLock = (fn) => { locked++; return fn(); };
    const bad = handle(JSON.stringify({ token: 'ok', action: 'saveCase', payload: {} }), d);
    expect(code(bad)).toBe('validation');
    const detail = handle(JSON.stringify({ token: 'ok', action: 'case', payload: { caseId: 'TC-002' } }), d);
    expect(detail.ok).toBe(true);
    const rec = (detail as { ok: true; data: { record: { submissionId: string } } }).data.record;
    const base = { ban: false, status: 'Notice Issued', hearingDate: null, outcome: '', notes: 'FIXTURE-NOTE: parent phoned, call back Thursday.', weeks: 1, backdatedTo: '2026-10-28', charge: 'Fixture charge', playerNumber: '7', division: 'Boys U16' };
    const r = handle(JSON.stringify({ token: 'ok', action: 'saveCase', payload: {
      caseId: 'TC-002', submissionId: rec.submissionId, base, changes: { ...base, status: 'Complete' },
    } }), d);
    expect(r.ok).toBe(true);
    expect(locked).toBe(2);
    expect(port.writes).toHaveLength(1);
  });
});
