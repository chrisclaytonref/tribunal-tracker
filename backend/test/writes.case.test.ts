import { describe, expect, it } from 'vitest';
import { FakePort } from '../src/fakePort';
import { ApiError } from '../src/errors';
import { readAll } from '../src/model';
import { currentEditable, firstFreeSlot, saveCase } from '../src/writes';
import { TC } from '../src/columns';
import { asRow, defaultTabs, PLAYER_NAMES, USER_EMAILS } from './fixtures';
import type { CaseEditable, SaveCaseRequest, UserRecord } from '../../shared/types';
import type { Cell } from '../src/port';
import type { TabName } from '../src/columns';

const user: UserRecord = { row: 3, email: USER_EMAILS.tribunal, name: 'Tom Tribunal', role: 'Tribunal', active: true };
const LISTS = {
  'Tribunal Cases!I6': ['Notice Issued', 'Hearing Date Set', 'Complete'],
  'Tribunal Cases!K6': ['Suspension', 'Time Served', 'Charges Dismissed', 'Good Behaviour Bond'],
  'All Suspensions!D6': ['Player', 'Coach'],
  'All Suspensions!F6': ['Boys U16', 'Girls U14'],
  'All Suspensions!I6': ['Fighting'],
};
const mk = (tabs: Partial<Record<TabName, Cell[][]>> = {}): FakePort =>
  new FakePort({ ...defaultTabs(), 'Change Log': [['header']], ...tabs }, '2026-12-07', LISTS);
const subOf = (id: string) => readAll(mk()).cases.find((c) => c.caseId === id)!.submissionId;
const req = (port: FakePort, caseId: string, changes: Partial<CaseEditable>, extra: Partial<SaveCaseRequest> = {}): SaveCaseRequest => {
  const base = currentEditable(readAll(port), caseId);
  return { caseId, submissionId: subOf(caseId), base, changes: { ...base, ...changes }, ...extra };
};
const err = (fn: () => unknown): ApiError => {
  try { fn(); } catch (e) { return e as ApiError; }
  throw new Error('expected an error');
};
const logRows = (p: FakePort) => p.readValues('Change Log').slice(1);

describe('saveCase', () => {
  it('status change writes only column 9 of the right row and logs old and new', () => {
    const p = mk();
    const out = saveCase(p, user, req(p, 'TC-002', { status: 'Hearing Date Set' }));
    expect(p.writes).toEqual([{ tab: 'Tribunal Cases', row: 7, col: TC.status + 1, values: [['Hearing Date Set']] }]);
    expect(logRows(p)).toEqual([[p.nowIso(), user.email, 'TC-002', 'Tribunal Cases', 'status', 'Notice Issued', 'Hearing Date Set']]);
    expect(out.record.status).toBe('Hearing Date Set');
    expect(out.history).toHaveLength(1);
  });

  it('mismatched Submission ID is a conflict and nothing is written', () => {
    const p = mk();
    const r = req(p, 'TC-002', { status: 'Complete' }, { submissionId: 'SUB-WRONG' });
    const e = err(() => saveCase(p, user, r));
    expect(e.code).toBe('conflict');
    expect(e.message).toBe("This case's row no longer matches its report. Ask an admin to check the sheet.");
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });

  it('stale base is a conflict and nothing is written', () => {
    const p = mk();
    const r = req(p, 'TC-002', { notes: 'new' });
    r.base = { ...r.base, status: 'Complete' };
    const e = err(() => saveCase(p, user, r));
    expect(e.code).toBe('conflict');
    expect(e.message).toBe('Someone else updated this case. Reload to see their changes.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });

  it('treats null and empty string as equal when comparing base', () => {
    const p = mk();
    const r = req(p, 'TC-005', { status: 'Complete' });
    r.base = { ...r.base, division: undefined, charge: '', hearingDate: null };
    expect(() => saveCase(p, user, r)).not.toThrow();
  });

  it('suspension without a hearing date is a validation error', () => {
    const p = mk();
    const e = err(() => saveCase(p, user, req(p, 'TC-005', { outcome: 'Suspension', weeks: 8, charge: 'Fighting', playerNumber: '3', division: 'Boys U16' })));
    expect(e.code).toBe('validation');
    expect(e.message).toBe('Set a hearing date before recording a suspension.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });

  it('over the maximum needs confirmation, then saves', () => {
    const p = mk();
    const e = err(() => saveCase(p, user, req(p, 'TC-003', { outcome: 'Suspension', weeks: 120 })));
    expect(e.code).toBe('confirm_needed');
    expect(e.message).toBe('120 weeks is more than the maximum for these charges (104 weeks). Save anyway?');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
    const out = saveCase(p, user, req(p, 'TC-003', { outcome: 'Suspension', weeks: 120 }, { confirmOverMax: true }));
    expect(out.suspension?.weeks).toBe(120);
    expect(out.record.outcome).toBe('Suspension');
  });

  it('creates a suspension in the first blank slot with U = caseId', () => {
    const p = mk();
    expect(firstFreeSlot(readAll(p))).toBe(10);
    const out = saveCase(p, user, req(p, 'TC-004', {
      outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08', charge: 'Fighting', playerNumber: '12', division: 'Boys U16',
    }));
    const row = p.readValues('All Suspensions')[9];
    expect(row[1]).toBe(PLAYER_NAMES[3]);
    expect(row[2]).toBe('12');
    expect(row[3]).toBe('Player');
    expect(row[4]).toBe('Southside Sharks');
    expect(row[5]).toBe('Boys U16');
    expect(row[8]).toBe('Fighting');
    expect(row[9]).toBe(4);
    expect(row[10]).toEqual({ date: '2026-12-08' });
    expect(row[20]).toBe('TC-004');
    expect(out.suspension?.row).toBe(10);
    const fields = logRows(p).filter((r) => r[3] === 'All Suspensions').map((r) => r[4]);
    expect(fields.sort()).toEqual(['charge', 'division', 'hearingDate', 'playerNumber', 'weeks']);
    expect(logRows(p)).toContainEqual([p.nowIso(), user.email, 'TC-004', 'All Suspensions', 'hearingDate', '', '2026-12-08']);
    expect(logRows(p).some((r) => r[3] === 'Tribunal Cases' && r[4] === 'outcome')).toBe(true);
  });

  it('skips a blank-name row that still holds data and uses the next fully blank one', () => {
    const tabs = defaultTabs();
    const as = tabs['All Suspensions']!;
    as[9] = asRow('', 3, null, null, 'TC-004'); // row 10: blank name but weeks and U filled
    as[10] = asRow('', null, null, null, ''); // row 11: blank name, other columns filled
    const p = mk({ 'All Suspensions': as });
    expect(firstFreeSlot(readAll(p))).toBe(12);
    saveCase(p, user, req(p, 'TC-005', {
      outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08', charge: 'Fighting', playerNumber: '12', division: 'Boys U16',
    }));
    expect(p.writes.every((w) => w.row === 12 || w.tab === 'Tribunal Cases')).toBe(true);
    expect(p.readValues('All Suspensions')[11][20]).toBe('TC-005');
    expect(p.readValues('All Suspensions')[9][20]).toBe('TC-004');
  });

  it('rejects a division that is not in the list, before writing', () => {
    const p = mk();
    const e = err(() => saveCase(p, user, req(p, 'TC-004', { outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08', division: 'Nope' })));
    expect(e.code).toBe('validation');
    expect(e.message).toBe('Choose a division for the suspension.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
    const e2 = err(() => saveCase(p, user, req(p, 'TC-004', { outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08' })));
    expect(e2.code).toBe('validation');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });

  it('all 40 slots full is no_slots and nothing is written', () => {
    const full: Cell[][] = [[], [], [], [], []];
    for (let i = 0; i < 40; i++) full.push(asRow(`Filler Person${i}`, 1, { date: '2026-11-01' }, null, `X-${i}`));
    const p = mk({ 'All Suspensions': full });
    expect(firstFreeSlot(readAll(p))).toBeNull();
    const e = err(() => saveCase(p, user, req(p, 'TC-004', {
      outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08', charge: 'Fighting', playerNumber: '12', division: 'Boys U16',
    })));
    expect(e.code).toBe('no_slots');
    expect(e.message).toBe('No free suspension slots left in the sheet. Ask the sheet owner to add more.');
    expect(p.writes).toEqual([]);
    expect(logRows(p)).toEqual([]);
  });

  describe('removing a linked suspension', () => {
    const withSuspensionOutcome = () => {
      const tabs = defaultTabs();
      tabs['Tribunal Cases']![7][TC.outcome] = 'Suspension'; // TC-003, row 8
      return mk({ 'Tribunal Cases': tabs['Tribunal Cases'] });
    };
    it('needs confirmation, and writes nothing without it', () => {
      const p = withSuspensionOutcome();
      const e = err(() => saveCase(p, user, req(p, 'TC-003', { outcome: 'Time Served' })));
      expect(e.code).toBe('confirm_needed');
      expect(e.message).toBe("This will remove Charlie Mockford's suspension. Continue?");
      expect(p.writes).toEqual([]);
      expect(logRows(p)).toEqual([]);
    });
    it('with confirmation clears the input columns to null', () => {
      const p = withSuspensionOutcome();
      const out = saveCase(p, user, req(p, 'TC-003', { outcome: 'Time Served' }, { confirmRemoveSuspension: true }));
      const row = p.readValues('All Suspensions')[7];
      for (const i of [1, 2, 3, 4, 5, 8, 9, 10, 11, 20]) expect(row[i]).toBeNull();
      expect(out.suspension).toBeNull();
      expect(logRows(p).some((r) => r[3] === 'All Suspensions' && r[4] === 'weeks' && r[5] === '2' && r[6] === '')).toBe(true);
    });
    it('logs every cleared old value', () => {
      const p = withSuspensionOutcome();
      saveCase(p, user, req(p, 'TC-003', { outcome: 'Time Served' }, { confirmRemoveSuspension: true }));
      const cleared = logRows(p).filter((r) => r[3] === 'All Suspensions').map((r) => [r[4], r[5], r[6]]);
      expect(cleared).toEqual([
        ['name', PLAYER_NAMES[2], ''], ['playerNumber', '7', ''], ['role', 'Player', ''], ['team', 'Fixture Team', ''],
        ['division', 'Boys U16', ''], ['charge', 'Fixture charge', ''], ['weeks', '2', ''], ['hearingDate', '2026-11-25', ''],
        ['caseId', 'TC-003', ''],
      ]);
      expect(logRows(p).every((r) => r[2] === 'TC-003')).toBe(true);
    });
  });

  describe('checks status, outcome and charge against the sheet lists', () => {
    const rejected = (caseId: string, changes: Partial<CaseEditable>, message: string) => {
      const p = mk();
      const e = err(() => saveCase(p, user, req(p, caseId, changes)));
      expect(e.code).toBe('validation');
      expect(e.message).toBe(message);
      expect(p.writes).toEqual([]);
      expect(logRows(p)).toEqual([]);
    };
    it('rejects a status that is not in the list', () => rejected('TC-002', { status: 'Closed-ish' }, 'Choose a status from the list.'));
    it('rejects an outcome that is not in the list, including a different casing', () => {
      rejected('TC-002', { outcome: 'Lifetime thing' }, 'Choose an outcome from the list.');
      rejected('TC-002', { outcome: 'charges dismissed' }, 'Choose an outcome from the list.');
    });
    it('rejects a new suspension with a blank charge or one not in the list', () => {
      const s = { outcome: 'Suspension', weeks: 4, hearingDate: '2026-12-08', playerNumber: '12', division: 'Boys U16' };
      rejected('TC-004', { ...s, charge: '' }, 'Choose a charge from the list.');
      rejected('TC-004', { ...s, charge: 'Jaywalking' }, 'Choose a charge from the list.');
    });
    it('rejects changing a linked suspension to a charge not in the list', () => {
      const tabs = defaultTabs();
      tabs['Tribunal Cases']![7][TC.outcome] = 'Suspension'; // TC-003
      const p = mk({ 'Tribunal Cases': tabs['Tribunal Cases'] });
      const e = err(() => saveCase(p, user, req(p, 'TC-003', { charge: 'Jaywalking' })));
      expect(e.code).toBe('validation');
      expect(e.message).toBe('Choose a charge from the list.');
      expect(p.writes).toEqual([]);
    });
    it('allows clearing the outcome and status to blank', () => {
      const p = mk();
      const out = saveCase(p, user, req(p, 'TC-004', { outcome: '', status: '' }));
      expect(out.record.outcome).toBe('');
      expect(out.record.status).toBe('');
    });
    it('does not re-check unchanged values already in the sheet', () => {
      const p = mk(); // TC-004 status 'Delayed (Date TBC)' is not in LISTS
      expect(() => saveCase(p, user, req(p, 'TC-004', { notes: 'just a note' }))).not.toThrow();
    });
  });

  describe('Penalty Ends (column O)', () => {
    const BOND = 'Good Behaviour Bond';
    const cell = (p: FakePort, row: number) => p.readValues('Tribunal Cases')[row - 1][TC.penaltyEnds];
    const withBond = (end: string | null) => {
      const tabs = defaultTabs();
      tabs['Tribunal Cases']![7][TC.outcome] = BOND; // TC-003, row 8, hearing 2026-12-10
      if (end) tabs['Tribunal Cases']![7][TC.penaltyEnds] = { date: end };
      return mk({ 'Tribunal Cases': tabs['Tribunal Cases'] });
    };

    it('writes Penalty Ends for a Good Behaviour Bond and logs it', () => {
      const p = mk();
      saveCase(p, user, req(p, 'TC-002', { outcome: BOND, hearingDate: '2026-12-10', penaltyEnds: '2027-06-30' }));
      expect(cell(p, 7)).toEqual({ date: '2027-06-30' });
      expect(logRows(p)).toContainEqual([p.nowIso(), user.email, 'TC-002', 'Tribunal Cases', 'penaltyEnds', '', '2027-06-30']);
    });

    it('rejects a bond end on or before the hearing date', () => {
      const p = mk();
      for (const end of ['2026-12-10', '2026-12-01']) {
        const e = err(() => saveCase(p, user, req(p, 'TC-002', { outcome: BOND, hearingDate: '2026-12-10', penaltyEnds: end })));
        expect(e.code).toBe('validation');
        expect(e.message).toBe('The bond must end after the hearing date.');
      }
      expect(p.writes).toEqual([]);
    });

    it('with no hearing date compares against the received date', () => {
      const p = mk(); // TC-002 received 2026-12-03
      const e = err(() => saveCase(p, user, req(p, 'TC-002', { outcome: BOND, penaltyEnds: '2026-12-03' })));
      expect(e.code).toBe('validation');
      expect(e.message).toBe('The bond must end after the received date.');
      expect(p.writes).toEqual([]);
    });

    it('clears Penalty Ends when the outcome changes away from Good Behaviour Bond', () => {
      const p = withBond('2027-06-30');
      saveCase(p, user, req(p, 'TC-003', { outcome: 'Time Served' }));
      expect(cell(p, 8)).toBeNull();
      expect(logRows(p)).toContainEqual([p.nowIso(), user.email, 'TC-003', 'Tribunal Cases', 'penaltyEnds', '2027-06-30', '']);
    });

    it('refuses before any write when the Penalty Ends header is missing', () => {
      const tabs = defaultTabs();
      tabs['Tribunal Cases']![TC.HEADER_ROW - 1][TC.penaltyEnds] = null;
      const p = mk({ 'Tribunal Cases': tabs['Tribunal Cases'] });
      const before = { tc: JSON.stringify(p.readValues('Tribunal Cases')), log: JSON.stringify(p.readValues('Change Log')) };
      const e = err(() => saveCase(p, user, req(p, 'TC-002', { outcome: BOND, hearingDate: '2026-12-10', penaltyEnds: '2027-06-30', notes: 'changed' })));
      expect(e.code).toBe('validation');
      expect(e.message).toBe("The Penalty Ends column isn't set up on the sheet. See SETUP.md.");
      expect(p.writes).toEqual([]);
      expect(JSON.stringify(p.readValues('Tribunal Cases'))).toBe(before.tc);
      expect(JSON.stringify(p.readValues('Change Log'))).toBe(before.log);
      expect(() => saveCase(p, user, req(p, 'TC-002', { notes: 'just notes' }))).not.toThrow();
    });

    it('with the header missing, a stray date in column O does not block a notes-only save on a non-bond case', () => {
      const tabs = defaultTabs();
      tabs['Tribunal Cases']![TC.HEADER_ROW - 1][TC.penaltyEnds] = null;
      tabs['Tribunal Cases']![7][TC.penaltyEnds] = { date: '2027-06-30' }; // TC-003, not a bond
      const p = mk({ 'Tribunal Cases': tabs['Tribunal Cases'] });
      expect(() => saveCase(p, user, req(p, 'TC-003', { notes: 'just notes' }))).not.toThrow();
    });

    it('rejects moving the hearing date to on or after an unchanged bond end', () => {
      const p = withBond('2027-06-30');
      const e = err(() => saveCase(p, user, req(p, 'TC-003', { hearingDate: '2027-07-01' })));
      expect(e.code).toBe('validation');
      expect(e.message).toBe('The bond must end after the hearing date.');
      expect(p.writes).toEqual([]);
    });

    it('rejects a Penalty Ends value that is not an ISO date', () => {
      const p = mk();
      const e = err(() => saveCase(p, user, req(p, 'TC-002', { outcome: BOND, hearingDate: '2026-12-10', penaltyEnds: '30/06/2027' })));
      expect(e.code).toBe('validation');
      expect(p.writes).toEqual([]);
    });

    it('clears a bond end date when penaltyEnds is null', () => {
      const p = withBond('2027-06-30');
      saveCase(p, user, req(p, 'TC-003', { penaltyEnds: null }));
      expect(cell(p, 8) ?? null).toBeNull();
      expect(logRows(p)).toContainEqual([p.nowIso(), user.email, 'TC-003', 'Tribunal Cases', 'penaltyEnds', '2027-06-30', '']);
    });

    it('treats a missing penaltyEnds in changes as no change', () => {
      const p = withBond('2027-06-30');
      const r = req(p, 'TC-003', { notes: 'n' });
      delete r.changes.penaltyEnds;
      saveCase(p, user, r);
      expect(p.writes.some((w) => w.tab === 'Tribunal Cases' && w.col === TC.penaltyEnds + 1)).toBe(false);
      expect(cell(p, 8)).toEqual({ date: '2027-06-30' });
    });

    it('stale base includes penaltyEnds when the client sends it', () => {
      const p = withBond('2027-06-30');
      const r = req(p, 'TC-003', { notes: 'n' });
      r.base = { ...r.base, penaltyEnds: '2027-01-01' };
      expect(err(() => saveCase(p, user, r)).code).toBe('conflict');
    });
  });

  it('never writes a formula column (FakePort would throw)', () => {
    const p = mk();
    expect(() => saveCase(p, user, req(p, 'TC-002', {
      ban: true, status: 'Complete', hearingDate: '2026-12-09', outcome: 'Time Served', notes: 'x',
    }))).not.toThrow();
    for (const w of p.writes) expect(['Tribunal Cases', 'All Suspensions']).toContain(w.tab);
  });
});
