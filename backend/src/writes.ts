import { AS, TC } from './columns';
import { highestMax } from './charges';
import { ApiError } from './errors';
import { readAll, type SheetData } from './model';
import type { Cell, SheetPort } from './port';
import { loadCaseDetail } from './views';
import type { CaseDetailDTO, CaseEditable, CaseRecord, SaveCaseRequest, UserRecord } from '../../shared/types';

type Scalar = string | number | boolean | null | undefined;
type CaseField = 'ban' | 'status' | 'hearingDate' | 'outcome' | 'notes';
type SuspField = 'weeks' | 'backdatedTo' | 'charge' | 'playerNumber' | 'division';

const CASE_FIELDS: { field: CaseField; col: number }[] = [
  { field: 'ban', col: TC.ban + 1 },
  { field: 'status', col: TC.status + 1 },
  { field: 'hearingDate', col: TC.hearing + 1 },
  { field: 'outcome', col: TC.outcome + 1 },
  { field: 'notes', col: TC.notes + 1 },
];
const SUSP_FIELDS: SuspField[] = ['weeks', 'backdatedTo', 'charge', 'playerNumber', 'division'];
const SUSP_COL: Record<SuspField, number> = {
  playerNumber: AS.playerNumber + 1, division: AS.division + 1,
  charge: AS.charge + 1, weeks: AS.weeks + 1, backdatedTo: AS.backdate + 1,
};
const AS_HEARING_COL = AS.hearing + 1;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const same = (a: Scalar, b: Scalar): boolean => (a ?? '') === (b ?? '');
const logText = (v: Scalar): string => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));
const dateCell = (iso: string | null): Cell => (iso === null ? null : { date: iso });
const fieldCell = (field: CaseField | SuspField, v: Scalar): Cell =>
  field === 'hearingDate' || field === 'backdatedTo' ? dateCell((v as string | null) ?? null) : (v ?? null);

function editableOf(d: SheetData, c: CaseRecord): CaseEditable {
  const s = d.suspensions.find((x) => x.caseId === c.caseId);
  return {
    ban: c.ban, status: c.status, hearingDate: c.hearingDate, outcome: c.outcome, notes: c.notes,
    weeks: s?.weeks ?? null, backdatedTo: s?.backdatedTo ?? null,
    charge: s?.charge ?? '', playerNumber: s?.playerNumber ?? '', division: s?.division ?? '',
  };
}

export function currentEditable(d: SheetData, caseId: string): CaseEditable {
  const c = d.cases.find((x) => x.caseId === caseId);
  if (!c) throw new ApiError('not_found', 'Case not found');
  return editableOf(d, c);
}

export function firstFreeSlot(d: SheetData): number | null {
  const used = new Set(d.suspensions.map((s) => s.row));
  for (let r = AS.FIRST_ROW; r <= AS.LAST_ROW; r++) if (!used.has(r)) return r;
  return null;
}

export function appendLog(
  port: SheetPort, user: UserRecord, caseId: string, tab: string, field: string, oldValue: Scalar, newValue: Scalar,
): void {
  port.appendRow('Change Log', [port.nowIso(), user.email, caseId, tab, field, logText(oldValue), logText(newValue)]);
}

function checkShape(ch: CaseEditable): void {
  const bad = typeof ch.ban !== 'boolean' || typeof ch.status !== 'string' || typeof ch.outcome !== 'string'
    || typeof ch.notes !== 'string' || typeof ch.charge !== 'string' || typeof ch.playerNumber !== 'string'
    || (ch.division !== undefined && typeof ch.division !== 'string')
    || (ch.hearingDate !== null && !(typeof ch.hearingDate === 'string' && ISO.test(ch.hearingDate)))
    || (ch.backdatedTo !== null && !(typeof ch.backdatedTo === 'string' && ISO.test(ch.backdatedTo)))
    || (ch.weeks !== null && !(Number.isInteger(ch.weeks) && ch.weeks >= 0));
  if (bad) throw new ApiError('validation', 'Some of the values are not valid. Check them and try again.');
}

export function saveCase(port: SheetPort, user: UserRecord, req: SaveCaseRequest): CaseDetailDTO {
  // 1. Re-read; the Case ID and Submission ID must both match one row.
  const d = readAll(port);
  const c = d.cases.find((x) => x.caseId === req.caseId && x.submissionId === req.submissionId);
  if (!c) throw new ApiError('conflict', "This case's row no longer matches its report. Ask an admin to check the sheet.");

  // 2. Stale base.
  const cur = editableOf(d, c);
  const base = req.base;
  const stale = !base
    || cur.ban !== base.ban
    || (['status', 'hearingDate', 'outcome', 'notes', 'weeks', 'backdatedTo', 'charge', 'playerNumber', 'division'] as const)
      .some((f) => !same(cur[f], base[f]));
  if (stale) throw new ApiError('conflict', 'Someone else updated this case. Reload to see their changes.');

  const ch = req.changes;
  checkShape(ch);
  const linked = d.suspensions.find((s) => s.caseId === c.caseId) ?? null;
  const wantsSusp = ch.outcome === 'Suspension';
  const weeks = ch.weeks ?? 0;
  const creating = wantsSusp && weeks > 0 && !linked;
  const updating = wantsSusp && linked !== null;
  const clearing = linked !== null && cur.outcome === 'Suspension' && !wantsSusp;
  const lists = { division: port.validationList('All Suspensions', 'F6') };
  const divisionChanged = ch.division !== undefined && !same(ch.division, cur.division);
  const badDivision = ch.division === undefined || !lists.division.includes(ch.division);

  // 3 and 4. Every check happens before the first write.
  if (wantsSusp && weeks > 0) {
    if (!ch.hearingDate) throw new ApiError('validation', 'Set a hearing date before recording a suspension.');
    const max = highestMax(c.charges);
    const reconfirm = !linked || weeks !== (cur.weeks ?? 0) || cur.outcome !== 'Suspension';
    if (reconfirm && !max.life && max.weeks !== null && weeks > max.weeks && !req.confirmOverMax) {
      throw new ApiError('confirm_needed', `${weeks} weeks is more than the maximum for these charges (${max.weeks} weeks). Save anyway?`);
    }
    if (!linked && firstFreeSlot(d) === null) {
      throw new ApiError('no_slots', 'No free suspension slots left in the sheet. Ask the sheet owner to add more.');
    }
  }
  if (creating && badDivision) throw new ApiError('validation', 'Choose a division for the suspension.');
  if (updating && divisionChanged && badDivision) throw new ApiError('validation', 'Choose a division for the suspension.');
  if (clearing && !req.confirmRemoveSuspension) {
    throw new ApiError('confirm_needed', `This will remove ${linked!.name}'s suspension. Continue?`);
  }

  // 5. Case row.
  for (const { field, col } of CASE_FIELDS) {
    if (same(cur[field], ch[field])) continue;
    port.writeCells('Tribunal Cases', c.row, col, [[fieldCell(field, ch[field])]]);
    appendLog(port, user, c.caseId, 'Tribunal Cases', field, cur[field], ch[field]);
  }

  // 6. Linked suspension row.
  const logSusp = (before: CaseEditable, after: Partial<Record<SuspField, Scalar>>) => {
    for (const f of SUSP_FIELDS) {
      if (f in after && !same(before[f], after[f])) appendLog(port, user, c.caseId, 'All Suspensions', f, before[f], after[f]);
    }
  };
  const syncHearing = linked !== null && !clearing && !same(cur.hearingDate, ch.hearingDate);
  if (creating) {
    const row = firstFreeSlot(d)!;
    port.writeCells('All Suspensions', row, AS.name + 1, [[c.name, ch.playerNumber, c.role, c.team, ch.division!]]);
    port.writeCells('All Suspensions', row, AS.charge + 1, [[ch.charge, weeks, dateCell(ch.hearingDate), dateCell(ch.backdatedTo)]]);
    port.writeCells('All Suspensions', row, AS.caseId + 1, [[c.caseId]]);
    logSusp(cur, { weeks, backdatedTo: ch.backdatedTo, charge: ch.charge, playerNumber: ch.playerNumber, division: ch.division });
  } else if (updating) {
    const after: Partial<Record<SuspField, Scalar>> = {};
    for (const f of SUSP_FIELDS) {
      if (f === 'division' ? !divisionChanged : same(cur[f], ch[f])) continue;
      port.writeCells('All Suspensions', linked!.row, SUSP_COL[f], [[fieldCell(f, ch[f])]]);
      after[f] = ch[f];
    }
    logSusp(cur, after);
  } else if (clearing) {
    const row = linked!.row;
    port.writeCells('All Suspensions', row, AS.name + 1, [[null, null, null, null, null]]);
    port.writeCells('All Suspensions', row, AS.charge + 1, [[null, null, null, null]]);
    port.writeCells('All Suspensions', row, AS.caseId + 1, [[null]]);
    logSusp(cur, { weeks: null, backdatedTo: null, charge: '', playerNumber: '', division: '' });
  }
  if (syncHearing) {
    port.writeCells('All Suspensions', linked!.row, AS_HEARING_COL, [[dateCell(ch.hearingDate)]]);
    appendLog(port, user, c.caseId, 'All Suspensions', 'hearingDate', cur.hearingDate, ch.hearingDate);
  }

  // 7. Fresh detail.
  return loadCaseDetail(port, c.caseId);
}
