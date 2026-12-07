import { describe, expect, it } from 'vitest';
import { FakePort } from '../src/fakePort';
import { ApiError } from '../src/errors';
import { readAll } from '../src/model';
import { removeSuspension, saveSuspension } from '../src/writes';
import { AS } from '../src/columns';
import { asRow, defaultTabs, logRows, PLAYER_NAMES, USER_EMAILS } from './fixtures';
import type { RemoveSuspensionRequest, SaveSuspensionRequest, SuspensionInputDTO, UserRecord } from '../../shared/types';
import type { Cell } from '../src/port';
import type { TabName } from '../src/columns';

const user: UserRecord = { row: 3, email: USER_EMAILS.tribunal, name: 'Tom Tribunal', role: 'Tribunal', active: true };
const LISTS = {
  'All Suspensions!D6': ['Player', 'Coach'],
  'All Suspensions!F6': ['Boys U16', 'Girls U14'],
  'All Suspensions!I6': ['Fighting', 'Spitting', 'Fixture charge'],
};
const mk = (tabs: Partial<Record<TabName, Cell[][]>> = {}): FakePort =>
  new FakePort({ ...defaultTabs(), 'Change Log': [['header']], ...tabs }, '2026-12-07', LISTS);
const err = (fn: () => unknown): ApiError => {
  try { fn(); } catch (e) { return e as ApiError; }
  throw new Error('expected an error');
};
const input = (o: Partial<SuspensionInputDTO> = {}): SuspensionInputDTO => ({
  name: 'Golf Madeup', playerNumber: '12', role: 'Player', team: 'Fixture Team', division: 'Boys U16',
  charge: 'Fighting', weeks: 3, hearingDate: '2026-12-01', backdatedTo: null, caseId: '', ...o,
});
const rejects = (values: Partial<SuspensionInputDTO>, message: string, code: ApiError['code'] = 'validation', p = mk()) => {
  const e = err(() => saveSuspension(p, user, { values: input(values) }));
  expect(e.code).toBe(code);
  expect(e.message).toBe(message);
  expect(p.writes).toEqual([]);
  expect(logRows(p)).toEqual([]);
};
const baseOf = (p: FakePort, row: number): SuspensionInputDTO => {
  const s = readAll(p).suspensions.find((x) => x.row === row)!;
  const { name, playerNumber, role, team, division, charge, weeks, hearingDate, backdatedTo, caseId } = s;
  return { name, playerNumber, role, team, division, charge, weeks, hearingDate, backdatedTo, caseId };
};

describe('saveSuspension, new', () => {
  it('writes the first free slot, logs each field with a blank case id, and returns the DTO', () => {
    const p = mk();
    const out = saveSuspension(p, user, { values: input({ backdatedTo: '2026-11-20' }) });
    expect(out.row).toBe(10);
    expect(out.name).toBe('Golf Madeup');
    expect(out.calc.state).toBeDefined();
    expect(p.writes.every((w) => w.tab === 'All Suspensions' && w.row === 10)).toBe(true);
    expect(baseOf(p, 10)).toEqual(input({ backdatedTo: '2026-11-20' }));
    const log = logRows(p);
    expect(log).toHaveLength(10 - 1); // name, number, role, team, division, charge, weeks, hearing, backdate
    expect(log[0]).toEqual([p.nowIso(), user.email, '', 'All Suspensions', 'name', '', 'Golf Madeup']);
    expect(log.every((r) => r[2] === '' && r[3] === 'All Suspensions')).toBe(true);
  });
  it('trims the name and links a case when given', () => {
    const p = mk();
    const out = saveSuspension(p, user, { values: input({ name: '  Golf Madeup ', caseId: 'TC-005' }) });
    expect(out.name).toBe('Golf Madeup');
    expect(out.caseId).toBe('TC-005');
    expect(logRows(p).every((r) => r[2] === 'TC-005')).toBe(true);
  });
  it('requires a name', () => rejects({ name: '   ' }, "Enter the person's name."));
  it('requires a role from the list', () => rejects({ role: 'Mascot' }, 'Choose a role from the list.'));
  it('requires a division from the list', () => rejects({ division: '' }, 'Choose a division for the suspension.'));
  it('requires a charge from the list', () => rejects({ charge: 'Jaywalking' }, 'Choose a charge from the list.'));
  it('rejects a blank charge even when the sheet list has a blank entry', () => {
    const p = new FakePort({ ...defaultTabs(), 'Change Log': [['header']] }, '2026-12-07', { ...LISTS, 'All Suspensions!I6': ['', 'Fighting'] });
    rejects({ charge: '' }, 'Choose a charge from the list.', 'validation', p);
  });
  it('requires weeks to be a whole number of 1 or more', () => {
    for (const weeks of [null, 0, -2, 1.5]) rejects({ weeks }, 'Weeks must be a whole number of 1 or more.');
  });
  it('requires a hearing date', () => rejects({ hearingDate: null }, 'Enter the hearing or decision date.'));
  it('rejects impossible calendar dates', () => {
    const msg = 'Some of the values are not valid. Check them and try again.';
    rejects({ hearingDate: '2026-02-31' }, msg);
    rejects({ backdatedTo: '2026-13-01' }, msg);
  });
  it('rejects a caseId that does not exist', () => rejects({ caseId: 'TC-999' }, 'No case with that ID.'));
  it('rejects a caseId that already has a suspension', () => rejects({ caseId: 'TC-002' }, 'That case already has a suspension.'));
  it('reports no_slots when all 40 slots are used', () => {
    const rows = Array.from({ length: 40 }, (_, i) => asRow(`Filler ${i}`, 1, { date: '2026-11-05' }, null, ''));
    const p = mk({ 'All Suspensions': [[], [], [], [], [], ...rows] });
    rejects({}, 'No free suspension slots left in the sheet. Ask the sheet owner to add more.', 'no_slots', p);
  });
});

describe('saveSuspension, edit', () => {
  it('updates the row, logs only changed fields, and ignores its own caseId in the uniqueness check', () => {
    const p = mk();
    const base = baseOf(p, 7);
    const out = saveSuspension(p, user, { row: 7, base, values: { ...base, weeks: 5, name: 'Bravo Renamed' } });
    expect(out.weeks).toBe(5);
    expect(out.caseId).toBe('TC-002');
    expect(out.name).toBe('Bravo Renamed');
    expect(logRows(p)).toEqual([
      [p.nowIso(), user.email, 'TC-002', 'All Suspensions', 'name', PLAYER_NAMES[1], 'Bravo Renamed'],
      [p.nowIso(), user.email, 'TC-002', 'All Suspensions', 'weeks', '1', '5'],
    ]);
  });
  it('conflict when the base is stale, writing nothing', () => {
    const p = mk();
    const base = { ...baseOf(p, 7), weeks: 99 };
    const e = err(() => saveSuspension(p, user, { row: 7, base, values: { ...base, weeks: 2 } }));
    expect(e.code).toBe('conflict');
    expect(e.message).toBe('Someone else updated this suspension. Reload to see their changes.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });
  it('conflict when no base is supplied', () => {
    const p = mk();
    const e = err(() => saveSuspension(p, user, { row: 7, values: baseOf(p, 7) } as SaveSuspensionRequest));
    expect(e.code).toBe('conflict');
    expect(p.writes).toEqual([]);
  });
  it('not_found for an empty row or a row outside 6-45', () => {
    for (const row of [10, 5, 46, 1.5]) {
      const p = mk();
      const e = err(() => saveSuspension(p, user, { row, base: input(), values: input() }));
      expect(e.code).toBe('not_found');
      expect(p.writes).toEqual([]);
      expect(logRows(p)).toEqual([]);
    }
  });
  it('rejects linking to another row\'s case', () => {
    const p = mk();
    const base = baseOf(p, 9); // unlinked row
    const e = err(() => saveSuspension(p, user, { row: 9, base, values: { ...base, caseId: 'TC-002' } }));
    expect(e.code).toBe('validation');
    expect(e.message).toBe('That case already has a suspension.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });
});

describe('removeSuspension', () => {
  it('writes null to the input columns only and logs each cleared field under the row caseId', () => {
    const p = mk();
    const base = baseOf(p, 7);
    removeSuspension(p, user, { row: 7, base });
    expect(p.writes).toEqual([
      { tab: 'All Suspensions', row: 7, col: AS.name + 1, values: [[null, null, null, null, null]] },
      { tab: 'All Suspensions', row: 7, col: AS.charge + 1, values: [[null, null, null, null]] },
      { tab: 'All Suspensions', row: 7, col: AS.caseId + 1, values: [[null]] },
    ]);
    expect(readAll(p).suspensions.some((s) => s.row === 7)).toBe(false);
    expect(readAll(p).freeSlotRows).toContain(7);
    const log = logRows(p);
    expect(log.map((r) => r[4])).toEqual(['name', 'playerNumber', 'role', 'team', 'division', 'charge', 'weeks', 'hearingDate', 'backdatedTo', 'caseId']);
    expect(log.every((r) => r[2] === 'TC-002' && r[3] === 'All Suspensions' && r[6] === '')).toBe(true);
  });
  it('uses a blank case id for an unlinked row', () => {
    const p = mk();
    removeSuspension(p, user, { row: 9, base: baseOf(p, 9) });
    expect(logRows(p).every((r) => r[2] === '')).toBe(true);
  });
  it('conflict on a stale base and not_found on an empty row, writing nothing', () => {
    const p = mk();
    const e1 = err(() => removeSuspension(p, user, { row: 7, base: { ...baseOf(p, 7), weeks: 9 } } as RemoveSuspensionRequest));
    const e2 = err(() => removeSuspension(p, user, { row: 10, base: input() }));
    expect(e1.code).toBe('conflict');
    expect(e2.code).toBe('not_found');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });
});
