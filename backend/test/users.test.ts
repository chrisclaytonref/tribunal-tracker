import { describe, expect, it } from 'vitest';
import { FakePort } from '../src/fakePort';
import { ApiError } from '../src/errors';
import { readAll } from '../src/model';
import { listUsers, saveUser } from '../src/users';
import { defaultTabs, logRows, USER_EMAILS } from './fixtures';
import type { Role, SaveUserRequest, UserRecord } from '../../shared/types';

const mk = (): FakePort => new FakePort({ ...defaultTabs(), 'Change Log': [['header']] }, '2026-12-07');
const admin = (p: FakePort): UserRecord => readAll(p).users.find((u) => u.email === USER_EMAILS.admin)!;
const err = (fn: () => unknown): ApiError => {
  try { fn(); } catch (e) { return e as ApiError; }
  throw new Error('expected an error');
};
const rejects = (p: FakePort, actor: UserRecord, req: Partial<SaveUserRequest>, code: ApiError['code'], message: string) => {
  const e = err(() => saveUser(p, actor, req as SaveUserRequest));
  expect(e.code).toBe(code);
  expect(e.message).toBe(message);
  expect(p.writes).toEqual([]);
  expect(logRows(p)).toEqual([]);
  expect(p.readValues('Users')).toHaveLength(4);
};
const ok = { email: 'new.person@example.test', name: 'New Person', role: 'Tribunal' as Role, active: true };

describe('listUsers', () => {
  it('returns active and inactive users', () => {
    const p = mk();
    saveUser(p, admin(p), { email: USER_EMAILS.supervisor, name: 'Sue Supervisor', role: 'Supervisor', active: false });
    const users = listUsers(readAll(p));
    expect(users).toHaveLength(3);
    expect(users.find((u) => u.email === USER_EMAILS.supervisor)!.active).toBe(false);
  });
});

describe('saveUser, new', () => {
  it('appends a lower-cased trimmed row with added by and on, and logs under Users', () => {
    const p = mk();
    const out = saveUser(p, admin(p), { ...ok, email: '  New.Person@Example.Test ', name: ' New Person ' });
    expect(p.readValues('Users')[4]).toEqual(['new.person@example.test', 'New Person', 'Tribunal', true, USER_EMAILS.admin, '2026-12-07']);
    expect(p.writes).toEqual([]);
    expect(out).toEqual({ row: 5, email: 'new.person@example.test', name: 'New Person', role: 'Tribunal', active: true });
    expect(logRows(p).map((r) => [r[2], r[3], r[4], r[5], r[6]])).toEqual([
      ['new.person@example.test', 'Users', 'email', '', 'new.person@example.test'],
      ['new.person@example.test', 'Users', 'name', '', 'New Person'],
      ['new.person@example.test', 'Users', 'role', '', 'Tribunal'],
      ['new.person@example.test', 'Users', 'active', '', 'TRUE'],
    ]);
  });
  it('rejects bad emails', () => {
    for (const email of ['', 'nobody', 'a@b', 'a@@b.com', 'a@b@c.com', 'a b@c.com', '@x.com', 'a@.com', 'a@b.']) {
      const p = mk();
      rejects(p, admin(p), { ...ok, email }, 'validation', 'Enter a valid email address.');
    }
  });
  it('rejects a role that is not exactly Admin, Tribunal or Supervisor', () => {
    for (const role of ['admin', 'Owner', '', undefined]) {
      const p = mk();
      rejects(p, admin(p), { ...ok, role: role as Role }, 'validation', 'Choose a role from the list.');
    }
  });
  it('requires a name and a real boolean for active', () => {
    const p = mk();
    rejects(p, admin(p), { ...ok, name: ' ' }, 'validation', "Enter the person's name.");
    rejects(p, admin(p), { ...ok, active: 'true' as unknown as boolean }, 'validation', 'Some of the values are not valid. Check them and try again.');
  });
});

describe('saveUser, existing', () => {
  it('writes only Name, Role and Active, leaving Added by and Added on alone', () => {
    const p = mk();
    const out = saveUser(p, admin(p), { email: USER_EMAILS.tribunal.toUpperCase(), name: 'Tom Renamed', role: 'Supervisor', active: false });
    expect(p.writes).toEqual([
      { tab: 'Users', row: 3, col: 2, values: [['Tom Renamed']] },
      { tab: 'Users', row: 3, col: 3, values: [['Supervisor']] },
      { tab: 'Users', row: 3, col: 4, values: [[false]] },
    ]);
    expect(p.readValues('Users')).toHaveLength(4);
    expect(out).toEqual({ row: 3, email: USER_EMAILS.tribunal, name: 'Tom Renamed', role: 'Supervisor', active: false });
    expect(logRows(p).map((r) => [r[3], r[4], r[5], r[6]])).toEqual([
      ['Users', 'name', 'Tom Tribunal', 'Tom Renamed'],
      ['Users', 'role', 'Tribunal', 'Supervisor'],
      ['Users', 'active', 'TRUE', 'FALSE'],
    ]);
    expect(logRows(p).every((r) => r[2] === USER_EMAILS.tribunal)).toBe(true);
  });
  it('writes nothing when nothing changed', () => {
    const p = mk();
    saveUser(p, admin(p), { email: USER_EMAILS.tribunal, name: 'Tom Tribunal', role: 'Tribunal', active: true });
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });
  it('an admin cannot demote or deactivate themselves', () => {
    const msg = "You can't remove your own admin access.";
    let p = mk();
    rejects(p, admin(p), { email: USER_EMAILS.admin, name: 'Ada Admin', role: 'Tribunal', active: true }, 'validation', msg);
    p = mk();
    rejects(p, admin(p), { email: USER_EMAILS.admin, name: 'Ada Admin', role: 'Admin', active: false }, 'validation', msg);
  });
  it('the last active admin cannot be demoted or deactivated by someone else', () => {
    const msg = 'There must be at least one active admin.';
    const p = mk();
    const actor: UserRecord = { row: 9, email: 'other.admin@example.test', name: 'Other', role: 'Admin', active: true }; // not in the sheet
    rejects(p, actor, { email: USER_EMAILS.admin, name: 'Ada Admin', role: 'Tribunal', active: true }, 'validation', msg);
    rejects(p, actor, { email: USER_EMAILS.admin, name: 'Ada Admin', role: 'Admin', active: false }, 'validation', msg);
  });
  it('allows demoting an admin when another active admin remains', () => {
    const p = mk();
    saveUser(p, admin(p), { email: 'second.admin@example.test', name: 'Second', role: 'Admin', active: true });
    const second = readAll(p).users.find((u) => u.email === 'second.admin@example.test')!;
    const out = saveUser(p, second, { email: USER_EMAILS.admin, name: 'Ada Admin', role: 'Tribunal', active: true });
    expect(out.role).toBe('Tribunal');
  });
});
