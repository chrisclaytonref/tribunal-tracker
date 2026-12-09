import { describe, it, expect } from 'vitest';
import { makePort, defaultTabs } from './fixtures';
import { readAll } from '../src/model';
import { buildBoard, buildPastCases, buildSuspensions, buildCaseDetail, readLog } from '../src/views';
import { TC, AS } from '../src/columns';
import type { EditorLists } from '../../shared/types';

const TODAY = '2026-12-07';
const lists: EditorLists = { status: [], outcome: [], role: [], division: [], charge: [] };
const data = (tabs = defaultTabs()) => readAll(makePort({ tabs }));
const card = (b: ReturnType<typeof buildBoard>, id: string) =>
  b.columns.flatMap((c) => c.cards.map((x) => ({ ...x, column: c.column }))).find((x) => x.caseId === id);

describe('buildBoard', () => {
  it('has the six columns in order', () => {
    expect(buildBoard(data(), TODAY).columns.map((c) => c.column)).toEqual(
      ['New report', 'Notice issued', 'Info requested', 'Hearing set', 'Delayed', 'Escalated']);
  });

  it('omits Complete cases and counts open, venue bans, serving', () => {
    const b = buildBoard(data(), TODAY);
    expect(card(b, 'TC-006')).toBeUndefined();
    expect(b.counts.open).toBe(5);
    expect(b.counts.venueBans).toBe(1);
    expect(b.counts.serving).toBe(3);
    expect(b.freeSlots).toBe(36);
  });

  it('maps statuses and tags', () => {
    const b = buildBoard(data(), TODAY);
    expect(card(b, 'TC-001')?.column).toBe('New report');
    expect(card(b, 'TC-002')).toMatchObject({ column: 'Notice issued', tags: ['No hearing date'] });
    expect(card(b, 'TC-003')).toMatchObject({ column: 'Hearing set', tags: [], hearingDate: '2026-12-10' });
    expect(card(b, 'TC-004')?.column).toBe('Delayed');
    expect(card(b, 'TC-005')).toMatchObject({ column: 'Escalated', tags: ['BV'], ban: true });
    expect(card(b, 'TC-001')?.tags).toContain('U18');
  });

  it('keeps Escalated for BV/BA only; a ticked ban elsewhere stays in its column', () => {
    const t = defaultTabs();
    t['Tribunal Cases']![TC.FIRST_ROW - 1 + 2][TC.ban] = true; // TC-003, Hearing Date Set
    const b = buildBoard(data(t), TODAY);
    const esc = b.columns.find((c) => c.column === 'Escalated')!.cards.map((c) => c.caseId);
    expect(esc).toEqual(['TC-005']);
    expect(card(b, 'TC-003')).toMatchObject({ column: 'Hearing set', ban: true });
    expect(card(b, 'TC-002')?.ban).toBe(false);
  });

  it('gives each card its received date, for its age', () => {
    const b = buildBoard(data(), TODAY);
    expect(card(b, 'TC-002')?.received).toBe('2026-12-03');
  });

  it('tags alternate procedure and rescheduled', () => {
    const t = defaultTabs();
    t['Tribunal Cases']![TC.FIRST_ROW - 1 + 0][TC.status] = 'Alternate Procedure';
    t['Tribunal Cases']![TC.FIRST_ROW - 1 + 3][TC.status] = 'Rescheduled';
    const b = buildBoard(data(t), TODAY);
    expect(card(b, 'TC-001')).toMatchObject({ column: 'Hearing set', tags: expect.arrayContaining(['Alt. procedure']) });
    expect(card(b, 'TC-004')).toMatchObject({ column: 'Delayed', tags: ['Rescheduled'] });
  });

  it('counts venue bans only when not Complete', () => {
    const t = defaultTabs();
    t['Tribunal Cases']![TC.FIRST_ROW - 1 + 5][TC.ban] = true; // TC-006 is Complete
    expect(buildBoard(data(t), TODAY).counts.venueBans).toBe(1);
  });

  it('counts hearings this week (Mon-Sun) only', () => {
    expect(buildBoard(data(), TODAY).counts.hearingsThisWeek).toBe(1);
    const t = defaultTabs();
    t['Tribunal Cases']![TC.FIRST_ROW - 1 + 2][TC.hearing] = { date: '2026-12-14' };
    expect(buildBoard(data(t), TODAY).counts.hearingsThisWeek).toBe(0);
  });

  it('does not count a suspension linked to a Charges Dismissed case as serving', () => {
    const d = data();
    d.cases.find((x) => x.caseId === 'TC-003')!.outcome = ' charges DISMISSED ';
    expect(buildBoard(d, TODAY).counts.serving).toBe(2);
  });

  it('does not count incomplete suspensions as serving', () => {
    const t = defaultTabs();
    t['All Suspensions']![AS.FIRST_ROW - 1 + 4] = [];
    t['All Suspensions']![AS.FIRST_ROW - 1 + 4][AS.name] = 'Half Filled';
    const d = data(t);
    expect(buildSuspensions(d, TODAY).find((s) => s.name === 'Half Filled')?.calc.state).toBe('incomplete');
    expect(buildBoard(d, TODAY).counts.serving).toBe(3);
    expect(buildBoard(d, TODAY).freeSlots).toBe(35);
  });
});

describe('buildSuspensions', () => {
  it('marks blank weeks or blank hearing date as incomplete without throwing', () => {
    const t = defaultTabs();
    const rows = t['All Suspensions']!;
    rows[AS.FIRST_ROW - 1 + 0][AS.weeks] = null;
    rows[AS.FIRST_ROW - 1 + 3][AS.hearing] = null;
    const s = buildSuspensions(data(t), TODAY);
    expect(s.filter((x) => x.calc.state === 'incomplete').map((x) => x.caseId)).toEqual(['TC-001', '']);
    expect(buildBoard(data(t), TODAY).counts.serving).toBe(1); // only TC-003 remains in progress
  });
});

describe('buildPastCases', () => {
  it('lists every case, newest received first then by case ID', () => {
    const a = buildPastCases(data());
    expect(a.map((r) => r.caseId)).toEqual(['TC-002', 'TC-006', 'TC-005', 'TC-004', 'TC-003', 'TC-001']);
    expect(a.find((r) => r.caseId === 'TC-001')!.teamDivision).toBe('Northside Hawks U16 · Section 1');
    expect(a.find((r) => r.caseId === 'TC-006')).toMatchObject({ status: 'Complete', outcome: 'Life Ban', hearingDate: '2026-11-26' });
  });
});

describe('buildCaseDetail', () => {
  it('returns max penalty, suggested charge and linked suspension', () => {
    const log = [{ timestamp: 't', email: 'e', tab: 'x', field: 'f', oldValue: 'a', newValue: 'b' }];
    const d = buildCaseDetail(data(), 'TC-003', log, lists, TODAY);
    expect(d.record.caseId).toBe('TC-003');
    expect(d.maxPenalty).toEqual({ weeks: 104, life: false });
    expect(d.suggestedCharge).toBe('Threatening or putting in fear');
    expect(d.suspension?.caseId).toBe('TC-003');
    expect(d.suspension?.calc.state).toBe('in_progress');
    expect(d.history).toBe(log);
    expect(d.lists).toBe(lists);
  });

  it('has a null suspension when none is linked', () => {
    expect(buildCaseDetail(data(), 'TC-004', [], lists, TODAY).suspension).toBeNull();
  });

  it('throws not_found for an unknown case', () => {
    expect(() => buildCaseDetail(data(), 'TC-999', [], lists, TODAY)).toThrow('not_found');
  });
});

describe('readLog', () => {
  it('returns [] when the Change Log tab does not exist', () => {
    expect(readLog(makePort(), 'TC-001')).toEqual([]);
  });

  it('filters by Case ID and sorts newest first', () => {
    const tabs = {
      ...defaultTabs(),
      'Change Log': [
        ['Timestamp', 'Email', 'Case ID', 'Tab', 'Field', 'Old', 'New'],
        ['2026-12-01T10:00:00Z', 'a@example.test', 'TC-001', 'Tribunal Cases', 'Status', '', 'Notice Issued'],
        ['2026-12-03T10:00:00Z', 'b@example.test', 'TC-002', 'Tribunal Cases', 'Status', '', 'X'],
        ['2026-12-05T10:00:00Z', 'c@example.test', 'TC-001', 'Tribunal Cases', 'Status', 'Notice Issued', 'Hearing Date Set'],
      ],
    };
    const log = readLog(makePort({ tabs }), 'TC-001');
    expect(log.map((l) => l.email)).toEqual(['c@example.test', 'a@example.test']);
    expect(log[0]).toEqual({ timestamp: '2026-12-05T10:00:00Z', email: 'c@example.test', tab: 'Tribunal Cases', field: 'Status', oldValue: 'Notice Issued', newValue: 'Hearing Date Set' });
  });
});
