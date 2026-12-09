import type { SheetPort } from './port';
import { ApiError } from './errors';
import { findActiveUser, verifyIdToken, type TokenInfoFetcher } from './auth';
import { readAll, readUsers } from './model';
import { buildBoard, buildPastCases, buildSuspensions, editorLists, linkableCases, loadCaseDetail } from './views';
import { removeSuspension, saveCase, saveSuspension } from './writes';
import { listUsers, saveUser } from './users';
import { buildSupervisorView } from './supervisor';
import { buildPenalties } from './penalties';
import type {
  ApiResponse, RemoveSuspensionRequest, Role, SaveCaseRequest, SaveSuspensionRequest, SaveUserRequest, PenaltiesDTO, UserRecord,
} from '../../shared/types';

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

const bodyOf = <T>(payload: unknown): T => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError('validation', 'A request body is required');
  return payload as T;
};

const ACTIONS: Record<string, ActionDef> = {
  me: { roles: ALL, run: ({ user }) => ({ email: user.email, name: user.name, role: user.role }) },
  supervisor: { roles: ALL, run: ({ deps }) => buildSupervisorView(readAll(deps.port), deps.port.today()) },
  board: { roles: STAFF, run: ({ deps }) => buildBoard(readAll(deps.port), deps.port.today()) },
  penalties: {
    roles: STAFF,
    run: ({ deps }): PenaltiesDTO => {
      const today = deps.port.today();
      const d = readAll(deps.port);
      return {
        penalties: buildPenalties(d, today), suspensions: buildSuspensions(d, today), freeSlots: buildBoard(d, today).freeSlots,
        lists: editorLists(deps.port), cases: linkableCases(d), pastCases: buildPastCases(d),
      };
    },
  },
  case: {
    roles: STAFF,
    run: ({ deps, payload }) => {
      const caseId = (payload as { caseId?: unknown } | null)?.caseId;
      if (typeof caseId !== 'string' || !caseId) throw new ApiError('validation', 'caseId is required');
      const p = deps.port;
      try {
        return loadCaseDetail(p, caseId);
      } catch (e) {
        if (e instanceof Error && e.message === 'not_found') throw new ApiError('not_found', 'Case not found');
        throw e;
      }
    },
  },
  users: { roles: ADMIN, run: ({ deps }) => listUsers(readAll(deps.port)) },
  saveCase: {
    roles: STAFF,
    write: true,
    run: ({ deps, user, payload }) => {
      const r = payload as Partial<SaveCaseRequest> | null;
      if (!r || typeof r.caseId !== 'string' || !r.caseId || typeof r.submissionId !== 'string' || !r.submissionId
        || !r.base || typeof r.base !== 'object' || !r.changes || typeof r.changes !== 'object') {
        throw new ApiError('validation', 'caseId, submissionId, base and changes are required');
      }
      return saveCase(deps.port, user, r as SaveCaseRequest);
    },
  },
  saveSuspension: {
    roles: STAFF,
    write: true,
    run: ({ deps, user, payload }) => saveSuspension(deps.port, user, bodyOf<SaveSuspensionRequest>(payload)),
  },
  removeSuspension: {
    roles: STAFF,
    write: true,
    run: ({ deps, user, payload }) => removeSuspension(deps.port, user, bodyOf<RemoveSuspensionRequest>(payload)),
  },
  saveUser: {
    roles: ADMIN,
    write: true,
    run: ({ deps, user, payload }) => saveUser(deps.port, user, bodyOf<SaveUserRequest>(payload)),
  },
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
