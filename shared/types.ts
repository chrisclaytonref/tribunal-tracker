export type Role = 'Admin' | 'Tribunal' | 'Supervisor';

export type ErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'no_slots'
  | 'confirm_needed';

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } };

export interface Charge { name: string; againstOfficial: boolean; max: string } // max e.g. "104", "LIFE", "n/a", "19*"

export interface CaseRecord {
  row: number; caseId: string; submissionId: string; received: string | null;
  name: string; role: string; under18: boolean; team: string; section: string; venue: string;
  reportedBy: string; witnesses: string[]; charges: Charge[]; account: string;
  ban: boolean; status: string; hearingDate: string | null; outcome: string; notes: string;
}

export interface SuspensionRecord {
  row: number; name: string; playerNumber: string; role: string; team: string;
  division: string; charge: string; weeks: number | null; hearingDate: string | null;
  backdatedTo: string | null; caseId: string;
}

export interface OffenceRule { name: string; group: string; maxNonOfficial: string; maxOfficial: string }

export interface UserRecord { row: number; email: string; name: string; role: Role; active: boolean }
