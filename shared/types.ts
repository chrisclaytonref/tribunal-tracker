export type Role = 'Admin' | 'Tribunal' | 'Supervisor';

export type ErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'no_slots'
  | 'confirm_needed'
  | 'busy';

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } };

export interface Charge { name: string; againstOfficial: boolean; max: string } // max e.g. "104", "LIFE", "n/a", "19*"

export type Night = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu';

export interface CaseRecord {
  row: number; caseId: string; submissionId: string; received: string | null;
  name: string; role: string; under18: boolean; team: string; section: string; venue: string;
  reportedBy: string; witnesses: string[]; charges: Charge[]; account: string;
  ban: boolean; status: string; hearingDate: string | null; outcome: string; notes: string;
  penaltyEnds: string | null;
}

export interface SuspensionRecord {
  row: number; name: string; playerNumber: string; role: string; team: string;
  division: string; charge: string; weeks: number | null; hearingDate: string | null;
  backdatedTo: string | null; caseId: string;
}

export interface OffenceRule { name: string; group: string; maxNonOfficial: string; maxOfficial: string }

export interface UserRecord { row: number; email: string; name: string; role: Role; active: boolean }

export type BoardColumn = 'New report' | 'Notice issued' | 'Info requested' | 'Hearing set' | 'Delayed' | 'Escalated';

export interface CardDTO {
  caseId: string; name: string; role: string; teamDivision: string; hearingDate: string | null; tags: string[]; ban: boolean;
  received: string | null;
}

export interface BoardDTO {
  counts: { open: number; hearingsThisWeek: number; serving: number; venueBans: number };
  columns: { column: BoardColumn; cards: CardDTO[] }[];
  freeSlots: number;
}

export interface ArchiveRowDTO {
  caseId: string; name: string; teamDivision: string; outcome: string; hearingDate: string | null; received: string | null;
}

export type SuspensionState = 'served' | 'in_progress' | 'not_yet' | 'incomplete';
export interface SuspensionCalc {
  state: SuspensionState;
  start: string | null;
  lastDay: string | null;
  returnDate: string | null;
  served: number;
  remaining: number;
  backdateCredit: number | null;
  label: string;
}

export interface SuspensionDTO extends SuspensionRecord { calc: SuspensionCalc }

/** A case that has no suspension yet, offered when adding one so its details fill in. */
export interface LinkableCaseDTO {
  caseId: string; name: string; role: string; team: string; section: string; charge: string;
  hearingDate: string | null; maxPenalty: { weeks: number | null; life: boolean };
}
export type PenaltyKind = 'suspension' | 'bond' | 'life_ban' | 'venue_ban';
export interface PenaltyDTO {
  kind: PenaltyKind; name: string; team: string; division: string; charge: string;
  from: string | null; until: string | null; // until null = open-ended; from null only when needsDetails
  status: string; needsDetails: boolean; caseId: string; row: number | null; // All Suspensions row for suspensions
}
export interface PastCaseDTO {
  caseId: string; name: string; teamDivision: string; status: string; outcome: string;
  hearingDate: string | null; received: string | null;
}
export interface PenaltiesDTO {
  penalties: PenaltyDTO[]; suspensions: SuspensionDTO[]; freeSlots: number;
  lists: EditorLists; cases: LinkableCaseDTO[]; pastCases: PastCaseDTO[];
}
export interface SuspensionsDTO { rows: SuspensionDTO[]; freeSlots: number; lists: EditorLists; cases: LinkableCaseDTO[] }

export interface LogEntryDTO { timestamp: string; email: string; tab: string; field: string; oldValue: string; newValue: string }

export interface EditorLists { status: string[]; outcome: string[]; role: string[]; division: string[]; charge: string[] }

export interface CaseDetailDTO {
  record: CaseRecord;
  maxPenalty: { weeks: number | null; life: boolean };
  suggestedCharge: string;
  suspension: SuspensionDTO | null;
  history: LogEntryDTO[];
  lists: EditorLists;
}

export type CompetitionGroup = 'Senior (Sun-Thu)' | 'Junior Saturday' | 'Junior Sunday' | 'Junior Tuesday';

export interface RestrictionDTO {
  name: string; role: string; team: string; division: string;
  group: CompetitionGroup | null; // null = show under every chip
  kind: 'suspension' | 'venue_ban' | 'life_ban'; reason: string;
  served: number | null; weeks: number | null; returnDate: string | null; endsThisWeek: boolean;
  starts: string | null; // a suspension's start date while it is still ahead; null otherwise
}
export interface OutcomeDTO { name: string; charge: string; outcome: string; weeks: number | null; state: string }
export interface SupervisorDTO { restrictions: RestrictionDTO[]; recentOutcomes: OutcomeDTO[] }

export interface CaseEditable {
  ban: boolean; status: string; hearingDate: string | null; outcome: string; notes: string;
  weeks: number | null; backdatedTo: string | null; charge: string; playerNumber: string; division?: string;
  /** End of a Good Behaviour Bond. Undefined from an older client means no change. */
  penaltyEnds?: string | null;
}
export interface SaveCaseRequest {
  caseId: string; submissionId: string; base: CaseEditable; changes: CaseEditable;
  confirmOverMax?: boolean; confirmRemoveSuspension?: boolean;
}

export interface SuspensionInputDTO {
  name: string; playerNumber: string; role: string; team: string; division: string;
  charge: string; weeks: number | null; hearingDate: string | null; backdatedTo: string | null; caseId: string;
}
export interface SaveSuspensionRequest { row?: number; base?: SuspensionInputDTO; values: SuspensionInputDTO }
export interface RemoveSuspensionRequest { row: number; base: SuspensionInputDTO }
export interface SaveUserRequest { email: string; name: string; role: Role; active: boolean }
