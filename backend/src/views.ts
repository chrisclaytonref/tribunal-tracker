import type { SheetData } from './model';
import type { Cell, SheetPort } from './port';
import { LOG, AS } from './columns';
import { readAll } from './model';
import { highestMax, mostSerious } from './charges';
import { computeSuspension } from './suspension';
import { weekRange } from './dates';
import type {
  ArchiveRowDTO, BoardColumn, BoardDTO, CardDTO, CaseDetailDTO, CaseRecord, EditorLists, LogEntryDTO, SuspensionDTO,
} from '../../shared/types';

const COLUMNS: BoardColumn[] = ['New report', 'Notice issued', 'Info requested', 'Hearing set', 'Delayed', 'Escalated'];

const STATUS_MAP: Record<string, { column: BoardColumn; tag?: string }> = {
  '': { column: 'New report' },
  'Notice Issued': { column: 'Notice issued' },
  'Additional Information Requested': { column: 'Info requested' },
  'Hearing Date Set': { column: 'Hearing set' },
  'Alternate Procedure': { column: 'Hearing set', tag: 'Alt. procedure' },
  'Delayed (Date TBC)': { column: 'Delayed' },
  'Rescheduled': { column: 'Delayed', tag: 'Rescheduled' },
  'Escalated (BV)': { column: 'Escalated', tag: 'BV' },
  'Escalated (BA)': { column: 'Escalated', tag: 'BA' },
};
const NEEDS_DATE = new Set<BoardColumn>(['Notice issued', 'Info requested', 'Hearing set']);

const teamDivision = (c: CaseRecord): string => [c.team, c.section].filter(Boolean).join(' · ');
const isComplete = (c: CaseRecord): boolean => c.status === 'Complete';

function toCard(c: CaseRecord, column: BoardColumn, statusTag?: string): CardDTO {
  const tags: string[] = [];
  if (c.ban) tags.push('Venue ban');
  if (statusTag) tags.push(statusTag);
  if (NEEDS_DATE.has(column) && !c.hearingDate) tags.push('No hearing date');
  if (c.under18) tags.push('U18');
  return { caseId: c.caseId, name: c.name, role: c.role, teamDivision: teamDivision(c), hearingDate: c.hearingDate, tags };
}

export function buildSuspensions(d: SheetData, today: string): SuspensionDTO[] {
  return d.suspensions.map((s) => ({ ...s, calc: computeSuspension(s, today) }));
}

export function buildBoard(d: SheetData, today: string): BoardDTO {
  const open = d.cases.filter((c) => !isComplete(c));
  const columns = COLUMNS.map((column) => ({ column, cards: [] as CardDTO[] }));
  for (const c of open) {
    const m = STATUS_MAP[c.status] ?? STATUS_MAP[''];
    columns.find((x) => x.column === m.column)!.cards.push(toCard(c, m.column, m.tag));
  }
  const { mon, sun } = weekRange(today);
  const serving = buildSuspensions(d, today).filter((s) => s.calc.state === 'in_progress' || s.calc.state === 'not_yet').length;
  const used = d.suspensions.filter((s) => s.row >= AS.FIRST_ROW && s.row <= AS.LAST_ROW).length;
  return {
    counts: {
      open: open.length,
      hearingsThisWeek: open.filter((c) => c.hearingDate !== null && c.hearingDate >= mon && c.hearingDate <= sun).length,
      serving,
      venueBans: open.filter((c) => c.ban).length,
    },
    columns,
    freeSlots: AS.LAST_ROW - AS.FIRST_ROW + 1 - used,
  };
}

export function buildArchive(d: SheetData): ArchiveRowDTO[] {
  return d.cases
    .filter(isComplete)
    .sort((a, b) => (b.received ?? '').localeCompare(a.received ?? ''))
    .map((c) => ({
      caseId: c.caseId, name: c.name, teamDivision: teamDivision(c), outcome: c.outcome,
      hearingDate: c.hearingDate, received: c.received,
    }));
}

export function buildCaseDetail(
  d: SheetData, caseId: string, log: LogEntryDTO[], lists: EditorLists, today: string,
): CaseDetailDTO {
  const record = d.cases.find((c) => c.caseId === caseId);
  if (!record) throw new Error('not_found');
  const s = d.suspensions.find((x) => x.caseId === caseId);
  return {
    record,
    maxPenalty: highestMax(record.charges),
    suggestedCharge: mostSerious(record.charges, d.guide),
    suspension: s ? { ...s, calc: computeSuspension(s, today) } : null,
    history: log,
    lists,
  };
}

const text = (c: Cell | undefined): string => {
  if (c === null || c === undefined) return '';
  if (typeof c === 'object') return c.date;
  return String(c).trim();
};

export function readLog(port: SheetPort, caseId: string): LogEntryDTO[] {
  return port.readValues('Change Log')
    .slice(LOG.FIRST_ROW - 1)
    .filter((r) => text(r[LOG.caseId]) === caseId)
    .map((r) => ({
      timestamp: text(r[LOG.timestamp]), email: text(r[LOG.email]), tab: text(r[LOG.tab]),
      field: text(r[LOG.field]), oldValue: text(r[LOG.oldValue]), newValue: text(r[LOG.newValue]),
    }))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function editorLists(p: SheetPort): EditorLists {
  return {
    status: p.validationList('Tribunal Cases', 'I6'),
    outcome: p.validationList('Tribunal Cases', 'K6'),
    role: p.validationList('All Suspensions', 'D6'),
    division: p.validationList('All Suspensions', 'F6'),
    charge: p.validationList('All Suspensions', 'I6'),
  };
}

/** Re-reads the sheet and builds the case detail. Throws Error('not_found') when the case is missing. */
export function loadCaseDetail(p: SheetPort, caseId: string): CaseDetailDTO {
  return buildCaseDetail(readAll(p), caseId, readLog(p, caseId), editorLists(p), p.today());
}
