import { FakePort } from '../src/fakePort';
import type { Cell } from '../src/port';
import type { TabName } from '../src/columns';
import { FR, TC, AS } from '../src/columns';
import type { OffenceRule } from '../../shared/types';

// Made-up fixture text, exported so privacy tests can assert absence.
export const ACCOUNT_TEXT = 'FIXTURE-ACCOUNT: player Alpha Testerson shouted at the referee after the third quarter.';
export const REPORTER_NAMES = ['Rita Reporter', 'Ronan Recorder', 'Robyn Rapporteur'];
export const REPORTER_EMAILS = ['rita.reporter@example.test', 'ronan.recorder@example.test', 'robyn.rapporteur@example.test'];
export const WITNESS_NAMES = ['Wendy Witness', 'Wally Watcher'];
export const NOTES_TEXT = 'FIXTURE-NOTE: parent phoned, call back Thursday.';
export const PLAYER_NAMES = ['Alpha Testerson', 'Bravo Sampleton', 'Charlie Mockford', 'Delta Fakeley', 'Echo Dummyman', 'Foxtrot Placeholder'];
export const USER_EMAILS = { admin: 'admin@example.test', tribunal: 'tribunal@example.test', supervisor: 'supervisor@example.test' };

const OFFENCE_ROWS: [string, string, number | string, number | string][] = [
  ['Attempt to elbow, kick, strike or trip', 'Contact', 10, 52],
  ['Elbowing, kicking, striking or tripping', 'Contact', 52, 'LIFE'],
  ['Spitting', 'Contact', 20, 52],
  ['Fighting', 'Contact', 52, 52],
  ['Tunnelling', 'Contact', 104, 104],
  ['Assault', 'Contact', 52, 104],
  ['Endanger with blood', 'Contact', 'LIFE', 'LIFE'],
  ['Avoidable contact with official', 'Contact', 'n/a', 52],
  ['Disputing decisions', 'Non-contact', 'n/a', 6],
  ['Offensive language', 'Non-contact', 10, 20],
  ['Obscene gesture', 'Non-contact', 10, 20],
  ['Threatening or putting in fear', 'Non-contact', 52, 104],
  ['Cause damage or injury', 'Other', 52, 52],
  ['Unsportsmanlike behaviour', 'Other', 6, 6],
  ['Gross breach of code', 'Other', 6, 6],
  ['Bring basketball into disrepute', 'Other', '19*', '19*'],
  ['Participate while suspended', 'Administrative', 5, 5],
  ['Contempt', 'Administrative', 20, 20],
  ['Cheating', 'Administrative', 'LIFE', 'LIFE'],
];
export const GUIDE_RULES: OffenceRule[] = OFFENCE_ROWS.map(([name, group, a, b]) => ({
  name, group, maxNonOfficial: String(a), maxOfficial: String(b),
}));

export const DIVISION_ROWS: [string, string][] = [
  ['Senior', 'Senior (Sun-Thu)'],
  ...['Boys U8', 'Boys U10', 'Boys U12', 'Boys U14', 'Boys U16', 'Girls U8', 'Girls U10', 'Girls U12', 'Girls U14'].map((d): [string, string] => [d, 'Junior Saturday']),
  ['Boys U18', 'Junior Sunday'], ['Boys U21', 'Junior Sunday'],
  ['Girls U16', 'Junior Tuesday'], ['Girls U18', 'Junior Tuesday'], ['Girls U20', 'Junior Tuesday'],
];

const place = (width: number, at: Record<number, Cell>): Cell[] => {
  const r: Cell[] = Array(width).fill(null);
  for (const [i, v] of Object.entries(at)) r[Number(i)] = v;
  return r;
};
const blankRows = (n: number): Cell[][] => Array.from({ length: n }, () => []);

interface FormSpec {
  sub: string; name: string; age: string; team: string; role: string; section: string; venue: string;
  rep: number; w1?: number; w2?: number; nonOff?: string; off?: string; other?: string;
  /** Column M as Jotform sent it (MM-DD-YYYY); a date cell means Sheets mis-read it day-first. */
  m: Cell;
}
const formRow = (f: FormSpec): Cell[] => place(26, {
  [FR.name]: f.name, [FR.age]: f.age, [FR.team]: f.team, [FR.role]: f.role, [FR.division]: f.section, [FR.venue]: f.venue,
  [FR.reporterName]: REPORTER_NAMES[f.rep], [FR.reporterRole]: 'Referee', [FR.reporterEmail]: REPORTER_EMAILS[f.rep],
  [FR.date]: f.m,
  [FR.w1Name]: f.w1 !== undefined ? WITNESS_NAMES[f.w1] : '', [FR.w1Role]: f.w1 !== undefined ? 'Coach' : '',
  [FR.w2Name]: f.w2 !== undefined ? WITNESS_NAMES[f.w2] : '', [FR.w2Role]: f.w2 !== undefined ? 'Scorer' : '',
  [FR.chargesNonOfficial]: f.nonOff ?? '', [FR.chargesOfficial]: f.off ?? '', [FR.chargesOther]: f.other ?? '',
  [FR.account]: ACCOUNT_TEXT, [FR.submissionId]: f.sub,
});

const FORMS: FormSpec[] = [
  { sub: 'SUB-1', m: '11-03-2026', name: PLAYER_NAMES[0], age: 'Under 18', team: 'Northside Hawks U16', role: 'Player', section: '1', venue: 'Fixture Stadium', rep: 0, w1: 0, w2: 1, off: 'Offensive Language (20)\nObscene Gesture (20)', other: 'Unsportsmanlike Behaviour (6)' },
  { sub: 'SUB-2', m: { date: '2026-03-12' }, name: PLAYER_NAMES[1], age: '18 or over', team: 'Eastside Owls', role: 'Player', section: 'Section 2', venue: 'Fixture Stadium', rep: 1, nonOff: 'Spitting (20)' },
  { sub: 'SUB-3', m: '11-10-2026', name: PLAYER_NAMES[2], age: '18 or over', team: 'Westside Wolves', role: 'Coach', section: '1', venue: 'Court Two', rep: 1, w1: 0, off: 'Threatening or Putting in Fear (104)' },
  { sub: 'SUB-4', m: '11-12-2026', name: PLAYER_NAMES[3], age: '18 or over', team: 'Southside Sharks', role: 'Player', section: '3', venue: 'Court Two', rep: 2, nonOff: 'Fighting (52)' },
  { sub: 'SUB-5', m: '11-15-2026', name: PLAYER_NAMES[4], age: '18 or over', team: 'Central Bears', role: 'Spectator', section: '1', venue: 'Fixture Stadium', rep: 2, other: 'Endanger with blood (LIFE)' },
  { sub: 'SUB-6', m: '11-20-2026', name: PLAYER_NAMES[5], age: '18 or over', team: 'Harbour Eagles', role: 'Player', section: '2', venue: 'Court Three', rep: 0, nonOff: 'Cheating (LIFE)' },
];

/** received = Tribunal Cases C, the sheet formula's already-corrected date. */
interface CaseSpec { id: string; i: number; received: Cell; status: string; hearing: Cell; outcome: string; ban: Cell; notes: string }
const CASES: CaseSpec[] = [
  { id: 'TC-001', i: 0, received: { date: '2026-11-03' }, status: '', hearing: null, outcome: '', ban: false, notes: '' },
  { id: 'TC-002', i: 1, received: { date: '2026-12-03' }, status: 'Notice Issued', hearing: null, outcome: '', ban: false, notes: NOTES_TEXT },
  { id: 'TC-003', i: 2, received: { date: '2026-11-10' }, status: 'Hearing Date Set', hearing: { date: '2026-12-10' }, outcome: '', ban: false, notes: '' },
  { id: 'TC-004', i: 3, received: { date: '2026-11-12' }, status: 'Delayed (Date TBC)', hearing: null, outcome: 'Charges Dismissed', ban: false, notes: '' },
  { id: 'TC-005', i: 4, received: { date: '2026-11-15' }, status: 'Escalated (BV)', hearing: null, outcome: '', ban: true, notes: '' },
  { id: 'TC-006', i: 5, received: { date: '2026-11-20' }, status: 'Complete', hearing: { date: '2026-11-26' }, outcome: 'Life Ban', ban: false, notes: '' },
];

const tcRow = (c: CaseSpec): Cell[] => place(14, {
  [TC.caseId]: c.id, [TC.submissionId]: FORMS[c.i].sub, [TC.received]: c.received,
  [TC.reportedPerson]: `${FORMS[c.i].name} (combined)`, [TC.teamDivision]: 'combined', [TC.charges]: 'combined',
  [TC.reportedBy]: 'combined', [TC.ban]: c.ban, [TC.status]: c.status, [TC.hearing]: c.hearing,
  [TC.outcome]: c.outcome, [TC.notes]: c.notes,
});

export const asRow = (name: string, weeks: Cell, hearing: Cell, backdate: Cell, caseId: string, n = '7'): Cell[] => place(21, {
  [AS.name]: name, [AS.playerNumber]: n, [AS.role]: 'Player', [AS.team]: 'Fixture Team', [AS.division]: 'Boys U16',
  [AS.charge]: 'Fixture charge', [AS.weeks]: weeks, [AS.hearing]: hearing, [AS.backdate]: backdate, [AS.caseId]: caseId,
});

export function defaultTabs(): Partial<Record<TabName, Cell[][]>> {
  return {
    'Form responses': [['header'], ...FORMS.map(formRow)],
    'Tribunal Cases': [...blankRows(TC.HEADER_ROW - 1), place(15, { [TC.penaltyEnds]: 'Penalty Ends' }), ...CASES.map(tcRow)],
    'All Suspensions': [
      ...blankRows(AS.FIRST_ROW - 1),
      asRow(PLAYER_NAMES[0], 40, { date: '2026-11-26' }, null, 'TC-001'),
      asRow(PLAYER_NAMES[1], 1, { date: '2026-11-05' }, { date: '2026-10-28' }, 'TC-002'),
      asRow(PLAYER_NAMES[2], 2, { date: '2026-11-25' }, null, 'TC-003'),
      asRow(PLAYER_NAMES[3], 4, { date: '2026-12-02' }, null, ''),
      [],
    ],
    'Offence Guide': [['Offence', 'Group', 'Non-official', 'Official'], ...OFFENCE_ROWS.map((r) => [...r])],
    'Divisions': [['Division', 'Calendar'], ...DIVISION_ROWS.map((r) => [...r])],
    'Senior Teams': [['Team', 'Nights'], ['Eastside Owls', 'Mon, Wed'], ['Harbour Eagles', 'thursday'], ['Broken Night FC', 'Fri']],
    'Users': [
      ['Email', 'Name', 'Role', 'Active'],
      [USER_EMAILS.admin, 'Ada Admin', 'Admin', true],
      [USER_EMAILS.tribunal, 'Tom Tribunal', 'Tribunal', 'TRUE'],
      [USER_EMAILS.supervisor, 'Sue Supervisor', 'Supervisor', true],
    ],
  };
}

export function makePort(overrides: { tabs?: Partial<Record<TabName, Cell[][]>>; today?: string } = {}): FakePort {
  return new FakePort({ ...defaultTabs(), ...overrides.tabs }, overrides.today ?? '2026-12-07');
}

/** Change Log rows appended so far, header excluded. */
export const logRows = (p: FakePort): Cell[][] => p.readValues('Change Log').slice(1);
