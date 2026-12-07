import { USERS } from './columns';
import { ApiError } from './errors';
import { readAll, readUsers, type SheetData } from './model';
import type { SheetPort } from './port';
import { appendLog } from './writes';
import type { Role, SaveUserRequest, UserRecord } from '../../shared/types';

const ROLES: Role[] = ['Admin', 'Tribunal', 'Supervisor'];
const EMAIL = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

export function listUsers(d: SheetData): UserRecord[] {
  return d.users;
}

export function saveUser(port: SheetPort, actor: UserRecord, req: SaveUserRequest): UserRecord {
  const r = (req ?? {}) as Partial<SaveUserRequest>;
  const email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : '';
  if (!EMAIL.test(email)) throw new ApiError('validation', 'Enter a valid email address.');
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name) throw new ApiError('validation', "Enter the person's name.");
  if (!ROLES.includes(r.role as Role)) throw new ApiError('validation', 'Choose a role from the list.');
  if (typeof r.active !== 'boolean') throw new ApiError('validation', 'Some of the values are not valid. Check them and try again.');
  const role = r.role as Role;
  const active = r.active;

  const users = readAll(port).users;
  const cur = users.find((u) => u.email === email) ?? null;
  const staysAdmin = role === 'Admin' && active;
  if (email === actor.email.toLowerCase() && !staysAdmin) {
    throw new ApiError('validation', "You can't remove your own admin access.");
  }
  if (cur && cur.role === 'Admin' && cur.active && !staysAdmin
    && !users.some((u) => u.email !== email && u.role === 'Admin' && u.active)) {
    throw new ApiError('validation', 'There must be at least one active admin.');
  }

  if (!cur) {
    port.appendRow('Users', [email, name, role, active, actor.email, port.today()]);
    appendLog(port, actor, email, 'Users', 'email', '', email);
    appendLog(port, actor, email, 'Users', 'name', '', name);
    appendLog(port, actor, email, 'Users', 'role', '', role);
    appendLog(port, actor, email, 'Users', 'active', '', active);
  } else {
    const changes: { field: 'name' | 'role' | 'active'; col: number; before: string | boolean; after: string | boolean }[] = [
      { field: 'name', col: USERS.name + 1, before: cur.name, after: name },
      { field: 'role', col: USERS.role + 1, before: cur.role, after: role },
      { field: 'active', col: USERS.active + 1, before: cur.active, after: active },
    ];
    for (const c of changes) {
      if (c.before === c.after) continue;
      port.writeCells('Users', cur.row, c.col, [[c.after]]);
      appendLog(port, actor, email, 'Users', c.field, c.before, c.after);
    }
  }
  return readUsers(port).find((u) => u.email === email)!;
}
