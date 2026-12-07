import type { SheetPort } from './port';
import { ApiError } from './errors';
import { findActiveUser, verifyIdToken, type TokenInfoFetcher } from './auth';
import { readAll, readUsers } from './model';
import { buildArchive, buildBoard, buildCaseDetail, buildSuspensions, readLog } from './views';
import { buildSupervisorView } from './supervisor';
import type { ApiResponse, EditorLists, Role, UserRecord } from '../../shared/types';

export { ApiError } from './errors';

export interface RouterDeps {
  port: SheetPort;
  clientId: string;
  fetchInfo: TokenInfoFetcher;
  nowSec: number;
  withLock<T>(fn: () => T): T;
}

const ALL: Role[] = ['Admin', 'Tribunal', 'Supervisor'];
const STAFF: Role[] = ['Admin', 'Tribunal'];
const ADMIN: Role[] = ['Admin'];

export interface ActionCtx { deps: RouterDeps; user: UserRecord; payload: unknown }
interface ActionDef { roles: Role[]; write?: boolean; run(ctx: ActionCtx): unknown }

const notImplemented = (): never => { throw new ApiError('validation', 'not implemented'); };

const ACTIONS: Record<string, ActionDef> = {
  me: { roles: ALL, run: ({ user }) => ({ email: user.email, name: user.name, role: user.role }) },
  supervisor: { roles: ALL, run: ({ deps }) => buildSupervisorView(readAll(deps.port), deps.port.today()) },
  board: { roles: STAFF, run: ({ deps }) => buildBoard(readAll(deps.port), deps.port.today()) },
  archive: { roles: STAFF, run: ({ deps }) => buildArchive(readAll(deps.port)) },
  suspensions: {
    roles: STAFF,
    run: ({ deps }) => {
      const today = deps.port.today();
      const d = readAll(deps.port);
      return { rows: buildSuspensions(d, today), freeSlots: buildBoard(d, today).freeSlots };
    },
  },
  case: {
    roles: STAFF,
    run: ({ deps, payload }) => {
      const caseId = (payload as { caseId?: unknown } | null)?.caseId;
      if (typeof caseId !== 'string' || !caseId) throw new ApiError('validation', 'caseId is required');
      const p = deps.port;
      const lists: EditorLists = {
        status: p.validationList('Tribunal Cases', 'I6'),
        outcome: p.validationList('Tribunal Cases', 'K6'),
        role: p.validationList('All Suspensions', 'D6'),
        division: p.validationList('All Suspensions', 'F6'),
        charge: p.validationList('All Suspensions', 'I6'),
      };
      try {
        return buildCaseDetail(readAll(p), caseId, readLog(p, caseId), lists, p.today());
      } catch (e) {
        if (e instanceof Error && e.message === 'not_found') throw new ApiError('not_found', 'Case not found');
        throw e;
      }
    },
  },
  users: { roles: ADMIN, run: ({ deps }) => readUsers(deps.port) },
  // Replaced by Tasks 7-8.
  saveCase: { roles: STAFF, write: true, run: notImplemented },
  saveSuspension: { roles: STAFF, write: true, run: notImplemented },
  removeSuspension: { roles: STAFF, write: true, run: notImplemented },
  saveUser: { roles: ADMIN, write: true, run: notImplemented },
};

const fail = (code: ApiError['code'], message: string): ApiResponse<never> => ({ ok: false, error: { code, message } });

export function handle(body: string, deps: RouterDeps): ApiResponse<unknown> {
  try {
    let req: { token?: unknown; action?: unknown; payload?: unknown };
    try {
      req = JSON.parse(body);
    } catch {
      return fail('unauthenticated', 'Sign in required');
    }
    if (!req || typeof req !== 'object' || typeof req.token !== 'string' || !req.token) {
      return fail('unauthenticated', 'Sign in required');
    }
    const email = verifyIdToken(req.token, deps.clientId, deps.fetchInfo, deps.nowSec);
    const user = email ? findActiveUser(readUsers(deps.port), email) : null;
    if (!user) return fail('unauthenticated', 'Sign in required');

    const def = typeof req.action === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, req.action) ? ACTIONS[req.action] : null;
    if (!def) return fail('validation', 'Unknown action');
    if (!def.roles.includes(user.role)) return fail('forbidden', 'Not permitted');

    const ctx: ActionCtx = { deps, user, payload: req.payload };
    const data = def.write ? deps.withLock(() => def.run(ctx)) : def.run(ctx);
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError) return fail(e.code, e.message);
    return fail('validation', 'Something went wrong');
  }
}
