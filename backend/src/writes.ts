import { AS, TC } from './columns';
import { highestMax } from './charges';
import { ApiError } from './errors';
import { readAll, type SheetData } from './model';
import type { Cell, SheetPort } from './port';
import { loadCaseDetail } from './views';
import { editorLists, buildSuspensions } from './views';
import type {
  CaseDetailDTO, CaseEditable, CaseRecord, RemoveSuspensionRequest, SaveCaseRequest, SaveSuspensionRequest,
  SuspensionDTO, SuspensionInputDTO, UserRecord,
} from '../../shared/types';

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
    penaltyEnds: c.penaltyEnds,
  };
}

export function currentEditable(d: SheetData, caseId: string): CaseEditable {
  const c = d.cases.find((x) => x.caseId === caseId);
  if (!c) throw new ApiError('not_found', 'Case not found');
  return editableOf(d, c);
}

export function firstFreeSlot(d: SheetData): number | null {
  return d.freeSlotRows[0] ?? null;
}

export function appendLog(
  port: SheetPort, user: UserRecord, caseId: string, tab: string, field: string, oldValue: Scalar, newValue: Scalar,
): void {
  port.appendRow('Change Log', [port.nowIso(), user.email, caseId, tab, field, logText(oldValue), logText(newValue)]);
}

/** Writes every All Suspensions input column of one row (B-F, I-L, U). */
function writeSuspensionInputs(port: SheetPort, row: number, v: SuspensionInputDTO): void {
  port.writeCells('All Suspensions', row, AS.name + 1, [[v.name, v.playerNumber, v.role, v.team, v.division]]);
  port.writeCells('All Suspensions', row, AS.charge + 1, [[v.charge, v.weeks, dateCell(v.hearingDate), dateCell(v.backdatedTo)]]);
  port.writeCells('All Suspensions', row, AS.caseId + 1, [[v.caseId]]);
}

function clearSuspensionInputs(port: SheetPort, row: number): void {
  port.writeCells('All Suspensions', row, AS.name + 1, [[null, null, null, null, null]]);
  port.writeCells('All Suspensions', row, AS.charge + 1, [[null, null, null, null]]);
  port.writeCells('All Suspensions', row, AS.caseId + 1, [[null]]);
}

function checkShape(ch: CaseEditable): void {
  const bad = typeof ch.ban !== 'boolean' || typeof ch.status !== 'string' || typeof ch.outcome !== 'string'
    || typeof ch.notes !== 'string' || typeof ch.charge !== 'string' || typeof ch.playerNumber !== 'string'
    || (ch.division !== undefined && typeof ch.division !== 'string')
    || (ch.hearingDate !== null && !(typeof ch.hearingDate === 'string' && ISO.test(ch.hearingDate)))
    || (ch.penaltyEnds != null && !(typeof ch.penaltyEnds === 'string' && ISO.test(ch.penaltyEnds)))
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
      .some((f) => !same(cur[f], base[f]))
    || (base.penaltyEnds !== undefined && !same(cur.penaltyEnds, base.penaltyEnds));
  if (stale) throw new ApiError('conflict', 'Someone else updated this case. Reload to see their changes.');

  const ch = req.changes;
  checkShape(ch);
  const linked = d.suspensions.find((s) => s.caseId === c.caseId) ?? null;
  const wantsSusp = ch.outcome === 'Suspension';
  const weeks = ch.weeks ?? 0;
  const creating = wantsSusp && weeks > 0 && !linked;
  const updating = wantsSusp && linked !== null;
  const clearing = linked !== null && cur.outcome === 'Suspension' && !wantsSusp;
  const lists = editorLists(port);
  const divisionChanged = ch.division !== undefined && !same(ch.division, cur.division);
  const badDivision = ch.division === undefined || !lists.division.includes(ch.division);
  const badCharge = !ch.charge || !lists.charge.includes(ch.charge);
  // A changed status or outcome must come from the sheet's list; blank clears it. Unchanged values are left alone.
  const offList = (f: 'status' | 'outcome') => !same(ch[f], cur[f]) && ch[f] !== '' && !lists[f].includes(ch[f]);

  // Penalty Ends (column O): only a Good Behaviour Bond keeps an end date.
  const isBond = ch.outcome.trim().toLowerCase() === 'good behaviour bond';
  const penaltyTarget = isBond ? (ch.penaltyEnds ?? cur.penaltyEnds ?? null) : null;
  const penaltyChanged = !same(penaltyTarget, cur.penaltyEnds);

  // 3 and 4. Every check happens before the first write.
  if (offList('status')) throw new ApiError('validation', 'Choose a status from the list.');
  if (offList('outcome')) throw new ApiError('validation', 'Choose an outcome from the list.');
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
  if ((creating || (updating && !same(ch.charge, cur.charge))) && badCharge) {
    throw new ApiError('validation', 'Choose a charge from the list.');
  }
  if (clearing && !req.confirmRemoveSuspension) {
    throw new ApiError('confirm_needed', `This will remove ${linked!.name}'s suspension. Continue?`);
  }

  if (penaltyChanged && penaltyTarget !== null) {
    if (!d.penaltyEndsReady) throw new ApiError('validation', "The Penalty Ends column isn't set up on the sheet. See SETUP.md.");
    const start = ch.hearingDate ?? c.received;
    if (start && penaltyTarget <= start) {
      throw new ApiError('validation', `The bond must end after the ${ch.hearingDate ? 'hearing' : 'received'} date.`);
    }
  }
  if (penaltyChanged && penaltyTarget === null && !d.penaltyEndsReady) {
    throw new ApiError('validation', "The Penalty Ends column isn't set up on the sheet. See SETUP.md.");
  }

  // 5. Case row.
  for (const { field, col } of CASE_FIELDS) {
    if (same(cur[field], ch[field])) continue;
    port.writeCells('Tribunal Cases', c.row, col, [[fieldCell(field, ch[field])]]);
    appendLog(port, user, c.caseId, 'Tribunal Cases', field, cur[field], ch[field]);
  }

  if (penaltyChanged) {
    port.writeCells('Tribunal Cases', c.row, TC.penaltyEnds + 1, [[dateCell(penaltyTarget)]]);
    appendLog(port, user, c.caseId, 'Tribunal Cases', 'penaltyEnds', cur.penaltyEnds, penaltyTarget);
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
    writeSuspensionInputs(port, row, {
      name: c.name, playerNumber: ch.playerNumber, role: c.role, team: c.team, division: ch.division!,
      charge: ch.charge, weeks, hearingDate: ch.hearingDate, backdatedTo: ch.backdatedTo, caseId: c.caseId,
    });
    logSusp(cur, { weeks, backdatedTo: ch.backdatedTo, charge: ch.charge, playerNumber: ch.playerNumber, division: ch.division });
    appendLog(port, user, c.caseId, 'All Suspensions', 'hearingDate', null, ch.hearingDate);
  } else if (updating) {
    const after: Partial<Record<SuspField, Scalar>> = {};
    for (const f of SUSP_FIELDS) {
      if (f === 'division' ? !divisionChanged : same(cur[f], ch[f])) continue;
      port.writeCells('All Suspensions', linked!.row, SUSP_COL[f], [[fieldCell(f, ch[f])]]);
      after[f] = ch[f];
    }
    logSusp(cur, after);
  } else if (clearing) {
    clearSuspensionInputs(port, linked!.row);
    logSuspensionChanges(port, user, c.caseId, suspensionInput(linked!), null);
  }
  if (syncHearing) {
    port.writeCells('All Suspensions', linked!.row, AS_HEARING_COL, [[dateCell(ch.hearingDate)]]);
    appendLog(port, user, c.caseId, 'All Suspensions', 'hearingDate', cur.hearingDate, ch.hearingDate);
  }

  // 7. Fresh detail.
  return loadCaseDetail(port, c.caseId);
}

// ---- Standalone suspensions ----

const SUSP_INPUT_KEYS: (keyof SuspensionInputDTO)[] = [
  'name', 'playerNumber', 'role', 'team', 'division', 'charge', 'weeks', 'hearingDate', 'backdatedTo', 'caseId',
];
const invalid = () => new ApiError('validation', 'Some of the values are not valid. Check them and try again.');
const STALE_SUSPENSION = 'Someone else updated this suspension. Reload to see their changes.';

function isRealDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function checkSuspensionShape(v: unknown): SuspensionInputDTO {
  if (!v || typeof v !== 'object') throw invalid();
  const o = v as Record<string, unknown>;
  const strs = ['name', 'playerNumber', 'role', 'team', 'division', 'charge', 'caseId'];
  if (strs.some((k) => typeof o[k] !== 'string')) throw invalid();
  if (o.weeks !== null && typeof o.weeks !== 'number') throw invalid();
  for (const k of ['hearingDate', 'backdatedTo']) {
    if (o[k] !== null && typeof o[k] !== 'string') throw invalid();
  }
  return o as unknown as SuspensionInputDTO;
}

const suspensionInput = (s: SheetData['suspensions'][number]): SuspensionInputDTO => ({
  name: s.name, playerNumber: s.playerNumber, role: s.role, team: s.team, division: s.division,
  charge: s.charge, weeks: s.weeks, hearingDate: s.hearingDate, backdatedTo: s.backdatedTo, caseId: s.caseId,
});

function matchesBase(cur: SuspensionInputDTO, base: unknown): boolean {
  if (!base || typeof base !== 'object') return false;
  const b = base as Record<string, Scalar>;
  return SUSP_INPUT_KEYS.every((k) => same(cur[k], b[k]));
}

function existingRow(d: SheetData, row: unknown): SheetData['suspensions'][number] {
  const s = Number.isInteger(row) ? d.suspensions.find((x) => x.row === row) : undefined;
  if (!s || (row as number) < AS.FIRST_ROW || (row as number) > AS.LAST_ROW) throw new ApiError('not_found', 'No suspension in that row.');
  return s;
}

function logSuspensionChanges(
  port: SheetPort, user: UserRecord, caseId: string, before: SuspensionInputDTO | null, after: SuspensionInputDTO | null,
): void {
  for (const k of SUSP_INPUT_KEYS) {
    const o = before ? before[k] : null;
    const n = after ? after[k] : null;
    if (!same(o, n)) appendLog(port, user, caseId, 'All Suspensions', k, o, n);
  }
}

export function saveSuspension(port: SheetPort, user: UserRecord, req: SaveSuspensionRequest): SuspensionDTO {
  const d = readAll(port);
  const editing = req.row !== undefined;
  const cur = editing ? existingRow(d, req.row) : null;
  if (cur && !matchesBase(suspensionInput(cur), req.base)) throw new ApiError('conflict', STALE_SUSPENSION);

  const raw = checkSuspensionShape(req.values);
  const v: SuspensionInputDTO = {
    ...raw, name: raw.name.trim(), playerNumber: raw.playerNumber.trim(), team: raw.team.trim(), caseId: raw.caseId.trim(),
  };
  const lists = editorLists(port);
  if (!v.name) throw new ApiError('validation', "Enter the person's name.");
  if (!lists.role.includes(v.role)) throw new ApiError('validation', 'Choose a role from the list.');
  if (!lists.division.includes(v.division)) throw new ApiError('validation', 'Choose a division for the suspension.');
  if (!v.charge || !lists.charge.includes(v.charge)) throw new ApiError('validation', 'Choose a charge from the list.');
  if (!Number.isInteger(v.weeks) || (v.weeks as number) < 1) throw new ApiError('validation', 'Weeks must be a whole number of 1 or more.');
  if (v.hearingDate === null || v.hearingDate === '') throw new ApiError('validation', 'Enter the hearing or decision date.');
  if (!isRealDate(v.hearingDate)) throw invalid();
  if (v.backdatedTo === '') v.backdatedTo = null;
  if (v.backdatedTo !== null && !isRealDate(v.backdatedTo)) throw invalid();
  if (v.caseId) {
    if (!d.cases.some((c) => c.caseId === v.caseId)) throw new ApiError('validation', 'No case with that ID.');
    if (d.suspensions.some((s) => s.caseId === v.caseId && s.row !== cur?.row)) {
      throw new ApiError('validation', 'That case already has a suspension.');
    }
  }
  const row = cur ? cur.row : firstFreeSlot(d);
  if (row === null) throw new ApiError('no_slots', 'No free suspension slots left in the sheet. Ask the sheet owner to add more.');

  writeSuspensionInputs(port, row, v);
  const before = cur ? suspensionInput(cur) : null;
  logSuspensionChanges(port, user, v.caseId || before?.caseId || '', before, v);

  const fresh = buildSuspensions(readAll(port), port.today()).find((s) => s.row === row);
  if (!fresh) throw new ApiError('not_found', 'No suspension in that row.');
  return fresh;
}

export function removeSuspension(port: SheetPort, user: UserRecord, req: RemoveSuspensionRequest): void {
  const d = readAll(port);
  const cur = existingRow(d, req.row);
  const before = suspensionInput(cur);
  if (!matchesBase(before, req.base)) throw new ApiError('conflict', STALE_SUSPENSION);
  clearSuspensionInputs(port, cur.row);
  logSuspensionChanges(port, user, before.caseId, before, null);
}
