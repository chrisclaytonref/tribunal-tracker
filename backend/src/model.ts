import { TC, FR, AS, OG, DIV, USERS, ST } from './columns';
import type { Cell, SheetPort } from './port';
import { parseJotformDate, cellToIso } from './dates';
import { parseCharges } from './charges';
import type { CaseRecord, Night, OffenceRule, Role, SuspensionRecord, UserRecord } from '../../shared/types';

export interface SheetData {
  cases: CaseRecord[];
  suspensions: SuspensionRecord[];
  guide: OffenceRule[];
  divisions: Record<string, string>;
  users: UserRecord[];
  /** Ascending 1-based rows in All Suspensions 6-45 whose writable input columns are all blank. */
  freeSlotRows: number[];
  /** Senior team (trimmed, lower-cased) to its Sun-Thu playing nights; teams with none are left out. */
  seniorNights: Record<string, Night[]>;
  /** True when Tribunal Cases row 5 has the "Penalty Ends" header at column O. */
  penaltyEndsReady: boolean;
}

const str = (c: Cell | undefined): string => {
  if (c === null || c === undefined) return '';
  if (typeof c === 'object') return c.date;
  return String(c).trim();
};
const isTrue = (c: Cell | undefined): boolean => c === true || (typeof c === 'string' && c.trim().toUpperCase() === 'TRUE');
const rowsFrom = (all: Cell[][], first: number): { row: number; cells: Cell[] }[] =>
  all.slice(first - 1).map((cells, i) => ({ row: first + i, cells }));

function readGuide(port: SheetPort): OffenceRule[] {
  return rowsFrom(port.readValues('Offence Guide'), OG.FIRST_ROW)
    .filter((r) => str(r.cells[OG.name]) !== '')
    .map((r) => ({
      name: str(r.cells[OG.name]), group: str(r.cells[OG.group]),
      maxNonOfficial: str(r.cells[OG.maxNonOfficial]), maxOfficial: str(r.cells[OG.maxOfficial]),
    }));
}

export function readUsers(port: SheetPort): UserRecord[] {
  const roles: Role[] = ['Admin', 'Tribunal', 'Supervisor'];
  return rowsFrom(port.readValues('Users'), USERS.FIRST_ROW)
    .filter((r) => str(r.cells[USERS.email]) !== '' && roles.includes(str(r.cells[USERS.role]) as Role))
    .map((r) => ({
      row: r.row, email: str(r.cells[USERS.email]).toLowerCase(), name: str(r.cells[USERS.name]),
      role: str(r.cells[USERS.role]) as Role, active: isTrue(r.cells[USERS.active]),
    }));
}

function readSuspensions(port: SheetPort): SuspensionRecord[] {
  return rowsFrom(port.readValues('All Suspensions'), AS.FIRST_ROW)
    .filter((r) => str(r.cells[AS.name]) !== '')
    .map((r) => {
      const w = r.cells[AS.weeks];
      return {
        row: r.row, name: str(r.cells[AS.name]), playerNumber: str(r.cells[AS.playerNumber]),
        role: str(r.cells[AS.role]), team: str(r.cells[AS.team]), division: str(r.cells[AS.division]),
        charge: str(r.cells[AS.charge]),
        weeks: typeof w === 'number' && w > 0 ? w : null,
        hearingDate: cellToIso(r.cells[AS.hearing] ?? null),
        backdatedTo: cellToIso(r.cells[AS.backdate] ?? null),
        caseId: str(r.cells[AS.caseId]),
      };
    });
}

function readCases(port: SheetPort, guide: OffenceRule[], penaltyEndsReady: boolean): CaseRecord[] {
  const forms = new Map<string, Cell[]>();
  for (const r of rowsFrom(port.readValues('Form responses'), FR.FIRST_ROW)) {
    const id = str(r.cells[FR.submissionId]);
    if (id) forms.set(id, r.cells);
  }
  return rowsFrom(port.readValues('Tribunal Cases'), TC.FIRST_ROW)
    .filter((r) => str(r.cells[TC.caseId]) !== '')
    .map((r) => {
      const c = r.cells;
      const submissionId = str(c[TC.submissionId]);
      const f = forms.get(submissionId) ?? [];
      const witness = (n: number, role: number) => {
        const name = str(f[n]);
        return name ? [`${name} (${str(f[role])})`] : [];
      };
      const reporter = str(f[FR.reporterName]);
      return {
        row: r.row, caseId: str(c[TC.caseId]), submissionId,
        // Spec §6: worked out from Form responses M with the sheet's own rule; C (already corrected) only as a fallback.
        received: parseJotformDate(f[FR.date] ?? null) ?? cellToIso(c[TC.received] ?? null),
        name: str(f[FR.name]) || str(c[TC.reportedPerson]),
        role: str(f[FR.role]), under18: str(f[FR.age]) === 'Under 18',
        team: str(f[FR.team]), section: str(f[FR.division]), venue: str(f[FR.venue]),
        reportedBy: reporter ? `${reporter} (${str(f[FR.reporterRole])})` : '',
        witnesses: [...witness(FR.w1Name, FR.w1Role), ...witness(FR.w2Name, FR.w2Role)],
        charges: parseCharges(str(f[FR.chargesNonOfficial]), str(f[FR.chargesOfficial]), str(f[FR.chargesOther]), guide),
        account: str(f[FR.account]),
        ban: isTrue(c[TC.ban]), status: str(c[TC.status]),
        hearingDate: cellToIso(c[TC.hearing] ?? null),
        outcome: str(c[TC.outcome]), notes: str(c[TC.notes]),
        penaltyEnds: penaltyEndsReady ? cellToIso(c[TC.penaltyEnds] ?? null) : null,
      };
    });
}

const INPUT_COLS = [AS.name, AS.playerNumber, AS.role, AS.team, AS.division, AS.charge, AS.weeks, AS.hearing, AS.backdate, AS.caseId];

function readFreeSlotRows(port: SheetPort): number[] {
  const all = port.readValues('All Suspensions');
  const out: number[] = [];
  for (let r = AS.FIRST_ROW; r <= AS.LAST_ROW; r++) {
    const cells = all[r - 1] ?? [];
    if (INPUT_COLS.every((c) => str(cells[c]) === '')) out.push(r);
  }
  return out;
}

const SENIOR_NIGHTS: Night[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

/** Sun-Thu only, 3-letter or full day names, any case, de-duplicated, in Sun to Thu order. */
export function parseNights(text: string): Night[] {
  const seen = new Set(text.split(/[^A-Za-z]+/).map((w) => w.slice(0, 3).toLowerCase()).filter((w) => w !== ''));
  return SENIOR_NIGHTS.filter((n) => seen.has(n.toLowerCase()));
}

function readSeniorNights(port: SheetPort): Record<string, Night[]> {
  const out: Record<string, Night[]> = {};
  for (const r of rowsFrom(port.readValues('Senior Teams'), ST.FIRST_ROW)) {
    const team = str(r.cells[ST.team]).toLowerCase();
    const nights = parseNights(str(r.cells[ST.nights]));
    if (team && nights.length) out[team] = [...(out[team] ?? []), ...nights];
  }
  for (const k of Object.keys(out)) out[k] = SENIOR_NIGHTS.filter((n) => out[k].includes(n));
  return out;
}

export function readAll(port: SheetPort): SheetData {
  const guide = readGuide(port);
  const divisions: Record<string, string> = {};
  for (const r of rowsFrom(port.readValues('Divisions'), DIV.FIRST_ROW)) {
    const d = str(r.cells[DIV.division]);
    if (d) divisions[d] = str(r.cells[DIV.calendar]);
  }
  const penaltyEndsReady = str((port.readValues('Tribunal Cases')[TC.HEADER_ROW - 1] ?? [])[TC.penaltyEnds]).toLowerCase() === 'penalty ends';
  return { cases: readCases(port, guide, penaltyEndsReady), suspensions: readSuspensions(port), guide, divisions, users: readUsers(port), freeSlotRows: readFreeSlotRows(port),
    seniorNights: readSeniorNights(port),
    penaltyEndsReady,
  };
}
