import { describe, it, expect } from 'vitest';
import { computeSuspension } from '../src/suspension';

const today = '2026-12-07';

describe('computeSuspension', () => {
  it('in progress: 40 weeks from 2026-11-26', () => {
    const r = computeSuspension({ weeks: 40, hearingDate: '2026-11-26', backdatedTo: null }, today);
    expect(r).toMatchObject({ state: 'in_progress', served: 1, remaining: 39, lastDay: '2027-09-01', returnDate: '2027-09-02', start: '2026-11-26' });
    expect(r.label).toBe('In progress (1 of 40 weeks)');
  });
  it('served using backdate', () => {
    const r = computeSuspension({ weeks: 1, hearingDate: '2026-11-05', backdatedTo: '2026-10-28' }, today);
    expect(r).toMatchObject({ state: 'served', start: '2026-10-28', lastDay: '2026-11-03', backdateCredit: 1, remaining: 0, served: 1, label: 'Served' });
  });
  it('2 weeks from 2026-11-25', () => {
    const r = computeSuspension({ weeks: 2, hearingDate: '2026-11-25', backdatedTo: null }, today);
    expect(r).toMatchObject({ state: 'in_progress', served: 1, lastDay: '2026-12-08', backdateCredit: null });
  });
  it('not yet served', () => {
    const r = computeSuspension({ weeks: 4, hearingDate: '2026-12-02', backdatedTo: null }, today);
    expect(r).toMatchObject({ state: 'not_yet', served: 0, remaining: 4, lastDay: '2026-12-29' });
    expect(r.label).toBe('Not yet served (4 weeks to go)');
  });
  it('incomplete when weeks or hearing missing', () => {
    for (const s of [
      { weeks: null, hearingDate: '2026-12-02', backdatedTo: null },
      { weeks: 3, hearingDate: null, backdatedTo: null },
    ]) {
      const r = computeSuspension(s, today);
      expect(r).toMatchObject({ state: 'incomplete', served: 0, start: null, lastDay: null, returnDate: null });
      expect(r.label).toBe('Incomplete: missing weeks or hearing date');
    }
  });
});
