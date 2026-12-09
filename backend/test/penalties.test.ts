import { describe, it, expect } from 'vitest';
import { makePort } from './fixtures';
import { readAll } from '../src/model';
import { buildPenalties } from '../src/penalties';
import { activeBetween } from '../../shared/penalties';
import type { PenaltyDTO } from '../../shared/types';

const TODAY = '2026-12-07';
const pen = (o: Partial<PenaltyDTO>): PenaltyDTO => ({
  kind: 'suspension', name: 'N', team: 'T', division: 'D', charge: 'C',
  from: '2026-04-01', until: '2026-06-30', status: '', needsDetails: false, caseId: '', row: null, ...o,
});

describe('activeBetween', () => {
  it('is inclusive at both edges', () => {
    expect(activeBetween(pen({}), '2026-06-30', '2026-08-01')).toBe(true);
    expect(activeBetween(pen({}), '2026-01-01', '2026-04-01')).toBe(true);
  });
  it('is false for ranges wholly before from or after until', () => {
    expect(activeBetween(pen({}), '2026-01-01', '2026-03-31')).toBe(false);
    expect(activeBetween(pen({}), '2026-07-01', '2026-08-01')).toBe(false);
  });
  it('open-ended is active for any range from `from` onwards', () => {
    const p = pen({ until: null });
    expect(activeBetween(p, '2030-01-01', '2030-02-01')).toBe(true);
    expect(activeBetween(p, '2026-01-01', '2026-03-31')).toBe(false);
  });
  it('needsDetails is always active', () => {
    expect(activeBetween(pen({ needsDetails: true, from: null, until: null }), '2020-01-01', '2020-01-02')).toBe(true);
  });
  it('treats a backwards range like the forwards one', () => {
    for (const p of [pen({}), pen({ until: null })]) {
      expect(activeBetween(p, '2026-06-30', '2026-04-01')).toBe(activeBetween(p, '2026-04-01', '2026-06-30'));
    }
    expect(activeBetween(pen({}), '2026-08-01', '2026-07-01')).toBe(false);
    expect(activeBetween(pen({}), '2026-05-01', '2026-03-01')).toBe(true);
    expect(activeBetween(pen({}), '2026-07-15', '2026-06-01')).toBe(true);
  });
});

describe('buildPenalties', () => {
  const load = () => readAll(makePort());
  const byCase = (list: PenaltyDTO[], id: string) => list.filter((p) => p.caseId === id);

  it('lists each suspension with its calculated period and label', () => {
    const d = load();
    const list = buildPenalties(d, TODAY).filter((p) => p.kind === 'suspension');
    expect(list).toHaveLength(d.suspensions.length);
    const tc1 = list.find((p) => p.caseId === 'TC-001')!;
    expect(tc1).toMatchObject({
      kind: 'suspension', row: 6, from: '2026-11-26', until: '2027-09-01', status: 'Serving week 2 of 40', needsDetails: false,
    });
  });

  it('flags a suspension with blank weeks as needing details', () => {
    const d = load();
    d.suspensions[2].weeks = null;
    const p = buildPenalties(d, TODAY).find((x) => x.caseId === 'TC-003')!;
    expect(p).toMatchObject({ needsDetails: true, from: null, status: 'Details incomplete' });
  });

  it('life ban: from the hearing date, open-ended', () => {
    const p = byCase(buildPenalties(load(), TODAY), 'TC-006')[0];
    expect(p).toMatchObject({ kind: 'life_ban', from: '2026-11-26', until: null, status: 'Life ban', division: 'Section 2' });
    expect(p.charge).toBe('Cheating');
  });

  it('interim venue ban is dated today', () => {
    const d = load();
    expect(byCase(buildPenalties(d, TODAY), 'TC-005')[0]).toMatchObject({
      kind: 'venue_ban', from: TODAY, until: TODAY, status: 'Interim: until the hearing', division: 'Section 1',
    });
    d.cases.find((c) => c.caseId === 'TC-005')!.hearingDate = '2026-12-14';
    expect(byCase(buildPenalties(d, TODAY), 'TC-005')[0].status).toBe('Interim: until the hearing on 14 Dec 2026');
  });

  it('interim venue ban only matches ranges that include today', () => {
    const p = byCase(buildPenalties(load(), TODAY), 'TC-005')[0];
    expect(p).toMatchObject({ from: TODAY, until: TODAY });
    expect(activeBetween(p, '2026-11-20', '2026-11-30')).toBe(false);
    expect(activeBetween(p, '2026-12-01', '2026-12-31')).toBe(true);
  });

  it('never invents a start date for a life ban or bond', () => {
    const d = load();
    const life = d.cases.find((x) => x.caseId === 'TC-006')!;
    life.hearingDate = null; life.received = null;
    const bond = d.cases.find((x) => x.caseId === 'TC-001')!;
    bond.outcome = 'Good Behaviour Bond'; bond.penaltyEnds = '2027-06-30'; bond.received = null; bond.hearingDate = null;
    const list = buildPenalties(d, TODAY);
    expect(byCase(list, 'TC-006')[0]).toMatchObject({ kind: 'life_ban', from: null, needsDetails: true, status: 'Life ban' });
    expect(byCase(list, 'TC-001').find((x) => x.kind === 'bond')).toMatchObject({ from: null, needsDetails: true, status: 'Bond until 30 Jun 2027' });
  });

  it('a suspension linked to a Charges Dismissed case is listed as needing removal', () => {
    const d = load();
    d.cases.find((x) => x.caseId === 'TC-003')!.outcome = ' Charges dismissed';
    const rows = byCase(buildPenalties(d, TODAY), 'TC-003');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'suspension', needsDetails: true, from: null, until: null,
      status: 'Case dismissed: remove this suspension',
    });
    expect(rows[0].row).not.toBeNull();
  });

  it('good behaviour bond uses the penalty end date', () => {
    const d = load();
    const c = d.cases.find((x) => x.caseId === 'TC-001')!;
    c.outcome = 'Good Behaviour Bond';
    c.penaltyEnds = '2027-06-30';
    const p = byCase(buildPenalties(d, TODAY), 'TC-001').find((x) => x.kind === 'bond')!;
    expect(p).toMatchObject({ from: c.received, until: '2027-06-30', status: 'Bond until 30 Jun 2027', needsDetails: false });
    c.hearingDate = '2026-12-01';
    expect(byCase(buildPenalties(d, TODAY), 'TC-001').find((x) => x.kind === 'bond')!.from).toBe('2026-12-01');
  });

  it('a bond with no end date needs details', () => {
    const d = load();
    const c = d.cases.find((x) => x.caseId === 'TC-002')!;
    c.outcome = 'Good Behaviour Bond';
    const p = byCase(buildPenalties(d, TODAY), 'TC-002').find((x) => x.kind === 'bond')!;
    expect(p).toMatchObject({ needsDetails: true, until: null, status: 'Bond, end date missing' });
  });

  it('Charges Dismissed produces no penalty even with the ban ticked', () => {
    const d = load();
    const c = d.cases.find((x) => x.caseId === 'TC-004')!;
    c.ban = true;
    c.outcome = ' charges dismissed ';
    expect(byCase(buildPenalties(d, TODAY), 'TC-004').filter((p) => p.kind !== 'suspension')).toEqual([]);
  });

  it('Warning and Time Served produce no case-based penalty', () => {
    const d = load();
    d.cases.find((x) => x.caseId === 'TC-001')!.outcome = 'Warning';
    d.cases.find((x) => x.caseId === 'TC-002')!.outcome = 'Time Served';
    expect(buildPenalties(d, TODAY).filter((p) => p.kind !== 'suspension' && ['TC-001', 'TC-002'].includes(p.caseId))).toEqual([]);
  });

  it('sorts needsDetails first, then newest from, then name', () => {
    const d = load();
    d.suspensions[2].weeks = null;
    const list = buildPenalties(d, TODAY);
    expect(list[0].needsDetails).toBe(true);
    const rest = list.slice(1).map((p) => p.from ?? '');
    expect(rest).toEqual([...rest].sort().reverse());
  });
});
