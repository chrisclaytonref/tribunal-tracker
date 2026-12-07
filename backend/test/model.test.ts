import { describe, it, expect } from 'vitest';
import { readAll } from '../src/model';
import { asRow, defaultTabs, makePort, GUIDE_RULES, PLAYER_NAMES, REPORTER_NAMES, WITNESS_NAMES, ACCOUNT_TEXT } from './fixtures';

describe('readAll', () => {
  const data = readAll(makePort());

  it('reads six cases joined to the form', () => {
    expect(data.cases).toHaveLength(6);
    const c = data.cases[0];
    expect(c).toMatchObject({
      row: 6, caseId: 'TC-001', name: PLAYER_NAMES[0], under18: true, role: 'Player', section: '1',
      reportedBy: `${REPORTER_NAMES[0]} (Referee)`, account: ACCOUNT_TEXT, status: '', hearingDate: null,
    });
    expect(c.witnesses).toEqual([`${WITNESS_NAMES[0]} (Coach)`, `${WITNESS_NAMES[1]} (Scorer)`]);
    expect(c.charges.map((x) => x.max)).toEqual(['20', '20', '6']);
    expect(data.cases[1].under18).toBe(false);
    expect(data.cases[1].section).toBe('Section 2');
  });

  it('parses received with the Jotform rule (string and mis-read date cell)', () => {
    expect(data.cases[0].received).toBe('2026-11-03');
    expect(data.cases[1].received).toBe('2026-12-03');
  });

  it('statuses, ban, outcome, hearing', () => {
    expect(data.cases.map((c) => c.status)).toEqual(['', 'Notice Issued', 'Hearing Date Set', 'Delayed (Date TBC)', 'Escalated (BV)', 'Complete']);
    expect(data.cases.filter((c) => c.ban).map((c) => c.caseId)).toEqual(['TC-005']);
    expect(data.cases[3].outcome).toBe('Charges Dismissed');
    expect(data.cases[5].outcome).toBe('Life Ban');
    expect(data.cases[2].hearingDate).toBe('2026-12-10');
    expect(data.cases[2].charges[0]).toEqual({ name: 'Threatening or Putting in Fear', againstOfficial: true, max: '104' });
  });

  it('skips blank-name suspension rows and normalises dates to null', () => {
    expect(data.suspensions).toHaveLength(4);
    expect(data.suspensions[0]).toMatchObject({ row: 6, weeks: 40, hearingDate: '2026-11-26', backdatedTo: null, caseId: 'TC-001' });
    expect(data.suspensions[1].backdatedTo).toBe('2026-10-28');
    expect(data.suspensions[3].caseId).toBe('');
  });

  it('leaves a blank-name row that still holds data out of suspensions and out of freeSlotRows', () => {
    const t = defaultTabs();
    t['All Suspensions']![9] = asRow('', 3, null, null, 'TC-009'); // row 10
    const d = readAll(makePort({ tabs: t }));
    expect(d.suspensions).toHaveLength(4);
    expect(d.suspensions.map((s) => s.name)).toEqual(data.suspensions.map((s) => s.name));
    expect(d.suspensions.some((s) => s.row === 10)).toBe(false);
    expect(d.freeSlotRows).not.toContain(10);
  });

  it('reads guide, divisions, users', () => {
    expect(data.guide).toEqual(GUIDE_RULES);
    expect(data.guide).toHaveLength(19);
    expect(Object.keys(data.divisions)).toHaveLength(15);
    expect(data.divisions['Girls U16']).toBe('Junior Tuesday');
    expect(data.users.map((u) => [u.role, u.active])).toEqual([['Admin', true], ['Tribunal', true], ['Supervisor', true]]);
  });

  it('tolerates a missing Users tab', () => {
    expect(readAll(makePort({ tabs: { Users: undefined } })).users).toEqual([]);
  });

  it('propagates real read errors on the Users tab', () => {
    const port = makePort();
    const orig = port.readValues.bind(port);
    port.readValues = (tab) => {
      if (tab === 'Users') throw new Error('quota exceeded');
      return orig(tab);
    };
    expect(() => readAll(port)).toThrow('quota exceeded');
  });
});

describe('freeSlotRows', () => {
  it('lists only fully blank rows in 6-45', () => {
    const d = readAll(makePort());
    expect(d.freeSlotRows[0]).toBe(10);
    expect(d.freeSlotRows).toHaveLength(36);
    expect(d.freeSlotRows.every((r) => r >= 6 && r <= 45)).toBe(true);
  });
  it('a blank-name row with U filled is not free', () => {
    const t = defaultTabs();
    t['All Suspensions']![9] = [...Array(20).fill(null), 'TC-009']; // only U filled
    expect(readAll(makePort({ tabs: t })).freeSlotRows).not.toContain(10);
  });
  it('a blank-name row with weeks filled is not free', () => {
    const t = defaultTabs();
    t['All Suspensions']![9] = [...Array(9).fill(null), 5]; // only weeks filled
    expect(readAll(makePort({ tabs: t })).freeSlotRows).not.toContain(10);
  });
});
