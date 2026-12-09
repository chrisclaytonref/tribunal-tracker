import { describe, it, expect } from 'vitest';
import { buildSupervisorView } from '../src/supervisor';
import { readAll } from '../src/model';
import { filterRestrictions } from '../../shared/supervisorFilter';
import type { RestrictionDTO } from '../../shared/types';
import {
  makePort, asRow, ACCOUNT_TEXT, REPORTER_NAMES, REPORTER_EMAILS, WITNESS_NAMES, NOTES_TEXT, PLAYER_NAMES,
} from './fixtures';

const ALL_NIGHTS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const TODAY = '2026-12-07'; // Monday; week is 2026-12-07 .. 2026-12-13
const SUSPENDED = ['Sierra Servingham', 'Tango Endsoon', 'Uniform Notyet', 'Victor Weeksblank', 'Whiskey Alreadyserved'];

const tabs = () => ({
  'All Suspensions': [
    ...Array.from({ length: 5 }, () => [] as never[]),
    asRow(SUSPENDED[0], 10, { date: '2026-11-23' }, null, ''),   // in progress, ends 2027-01-31
    asRow(SUSPENDED[1], 1, { date: '2026-12-02' }, null, ''),    // serving week 1, last day 2026-12-08
    asRow(SUSPENDED[2], 3, { date: '2026-12-10' }, null, ''),    // starts 2026-12-10
    asRow(SUSPENDED[3], null, { date: '2026-12-01' }, null, ''), // weeks blank -> incomplete
    asRow(SUSPENDED[4], 2, { date: '2026-10-01' }, null, ''),    // served
  ],
});

const build = () => {
  const port = makePort({ tabs: tabs() });
  const data = readAll(port);
  return { data, view: buildSupervisorView(data, TODAY) };
};

describe('buildSupervisorView', () => {
  it('fixture sanity: notes text sits on a pending, non-ban case', () => {
    const { data } = build();
    const c = data.cases.find((x) => x.notes === NOTES_TEXT);
    expect(c).toBeDefined();
    expect(c!.status).not.toBe('Complete');
    expect(c!.ban).toBe(false);
    expect(data.cases.filter((x) => x.status !== 'Complete' && !x.ban && x.outcome === '').length).toBeGreaterThan(0);
  });

  it('exposes none of the private case data', () => {
    const { view } = build();
    const json = JSON.stringify(view);
    for (const secret of [ACCOUNT_TEXT, NOTES_TEXT, ...REPORTER_NAMES, ...REPORTER_EMAILS, ...WITNESS_NAMES]) {
      expect(json).not.toContain(secret);
    }
    // pending cases without a ban: Alpha, Bravo, Charlie; dismissed case: Delta
    for (const n of PLAYER_NAMES.slice(0, 4)) expect(json).not.toContain(n);
  });

  it('only emits the DTO keys', () => {
    const { view } = build();
    const rKeys = ['name', 'role', 'team', 'division', 'nights', 'nightKnown', 'kind', 'reason', 'served', 'weeks', 'returnDate', 'endsThisWeek', 'starts'].sort();
    const oKeys = ['name', 'charge', 'outcome', 'weeks', 'state'].sort();
    expect(view.restrictions.length).toBeGreaterThan(0);
    expect(view.recentOutcomes.length).toBeGreaterThan(0);
    for (const r of view.restrictions) expect(Object.keys(r).sort()).toEqual(rKeys);
    for (const o of view.recentOutcomes) expect(Object.keys(o).sort()).toEqual(oKeys);
  });

  it('lists current and upcoming suspensions and bans, by team then name', () => {
    const { view } = build();
    expect(view.restrictions.map((r) => [r.kind, r.name])).toEqual([
      ['venue_ban', PLAYER_NAMES[4]], // Central Bears
      ['suspension', SUSPENDED[0]], // Fixture Team
      ['suspension', SUSPENDED[1]],
      ['suspension', SUSPENDED[2]],
      ['life_ban', PLAYER_NAMES[5]], // Harbour Eagles
    ]);
    const names = view.restrictions.map((r) => r.name);
    expect(names).not.toContain(SUSPENDED[3]); // weeks blank
    expect(names).not.toContain(SUSPENDED[4]); // served
  });

  it('shows the venue ban and life ban on every night', () => {
    const { view } = build();
    const vb = view.restrictions.find((r) => r.kind === 'venue_ban')!;
    expect(vb.nights).toEqual(ALL_NIGHTS);
    expect(vb.nightKnown).toBe(true);
    expect(vb.reason).toBe("Can't attend any venue until the hearing");
    expect(vb.team).toBe('Central Bears');
    expect(vb.division).toBe('Section 1');
    const lb = view.restrictions.find((r) => r.kind === 'life_ban')!;
    expect(lb.nights).toEqual(ALL_NIGHTS);
    expect(lb.nightKnown).toBe(true);
    expect(lb.reason).toBe("Life ban: can't take part");
  });

  it('includes the hearing date in a venue ban reason when set', () => {
    const port = makePort({ tabs: tabs() });
    const data = readAll(port);
    data.cases.find((c) => c.ban)!.hearingDate = '2026-12-14';
    const vb = buildSupervisorView(data, TODAY).restrictions.find((r) => r.kind === 'venue_ban')!;
    expect(vb.reason).toBe("Can't attend any venue until the hearing on 14 Dec 2026");
  });

  it('never lists a Charges Dismissed case, even with the ban ticked and not Complete (any case or spacing)', () => {
    for (const outcome of ['Charges Dismissed', '  charges dismissed ', 'CHARGES DISMISSED']) {
      const data = readAll(makePort({ tabs: tabs() }));
      const c = data.cases.find((x) => x.ban)!;
      c.outcome = outcome;
      expect(c.status).not.toBe('Complete');
      const view = buildSupervisorView(data, TODAY);
      expect(view.restrictions.map((r) => r.name)).not.toContain(c.name);
      expect(JSON.stringify(view)).not.toContain(c.name);
    }
  });

  it('never lists a Complete Charges Dismissed case in recent outcomes, whatever its casing', () => {
    const data = readAll(makePort({ tabs: tabs() }));
    const c = data.cases.find((x) => x.caseId === 'TC-004')!;
    c.status = 'Complete';
    c.outcome = ' charges DISMISSED';
    expect(JSON.stringify(buildSupervisorView(data, TODAY))).not.toContain(c.name);
  });

  it('never lists a Good Behaviour Bond, whatever its casing, in recent outcomes or restrictions', () => {
    const data = readAll(makePort({ tabs: tabs() }));
    const c = data.cases.find((x) => x.caseId === 'TC-006')!;
    c.status = 'Complete';
    c.outcome = ' good behaviour BOND ';
    const view = buildSupervisorView(data, TODAY);
    expect(view.recentOutcomes.map((o) => o.name)).not.toContain(c.name);
    expect(view.restrictions.map((r) => r.name)).not.toContain(c.name);
    expect(JSON.stringify(view)).not.toContain(c.name);
  });

  it('shows a life ban whether or not the case is marked Complete', () => {
    const data = readAll(makePort({ tabs: tabs() }));
    const c = data.cases.find((x) => x.caseId === 'TC-002')!;
    c.outcome = 'life ban ';
    expect(c.status).not.toBe('Complete');
    const lb = buildSupervisorView(data, TODAY).restrictions.filter((r) => r.kind === 'life_ban').map((r) => r.name);
    expect(lb).toContain(c.name);
    expect(lb).toContain(PLAYER_NAMES[5]);
  });

  it('gives the start date only for a suspension that has not started yet', () => {
    const { view } = build();
    const by = (n: string) => view.restrictions.find((r) => r.name === n)!;
    expect(by(SUSPENDED[2]).starts).toBe('2026-12-10');
    expect(by(SUSPENDED[0]).starts).toBeNull();
    expect(by(SUSPENDED[1]).starts).toBeNull();
    expect(by(PLAYER_NAMES[4]).starts).toBeNull();
  });

  it('flags suspensions ending this week and maps the night', () => {
    const { view } = build();
    const ends = view.restrictions.find((r) => r.name === SUSPENDED[1])!;
    expect(ends.endsThisWeek).toBe(true);
    expect(ends.nights).toEqual(['Sat']);
    expect(ends.weeks).toBe(1);
    expect(ends.returnDate).toBe('2026-12-09');
    const later = view.restrictions.find((r) => r.name === SUSPENDED[0])!;
    expect(later.endsThisWeek).toBe(false);
    expect(later.served).toBe(2);
  });

  it('maps junior divisions to their night and senior teams to their listed nights', () => {
    const data = readAll(makePort({ tabs: tabs() }));
    const by = (n: string) => data.suspensions.find((x) => x.name === n)!;
    by(SUSPENDED[0]).division = 'Boys U18';
    by(SUSPENDED[1]).division = 'Girls U18';
    by(SUSPENDED[2]).division = 'Senior';
    by(SUSPENDED[2]).team = ' eastside OWLS ';
    const v = buildSupervisorView(data, TODAY).restrictions;
    const get = (n: string) => v.find((r) => r.name === n)!;
    expect(get(SUSPENDED[0])).toMatchObject({ nights: ['Sun'], nightKnown: true });
    expect(get(SUSPENDED[1])).toMatchObject({ nights: ['Tue'], nightKnown: true });
    expect(get(SUSPENDED[2])).toMatchObject({ nights: ['Mon', 'Wed'], nightKnown: true });
  });

  it('a senior team with no recorded night gets Sun-Thu and nightKnown false; unknown division gets all six', () => {
    const data = readAll(makePort({ tabs: tabs() }));
    const by = (n: string) => data.suspensions.find((x) => x.name === n)!;
    by(SUSPENDED[0]).division = 'Senior';
    by(SUSPENDED[0]).team = 'Broken Night FC';
    by(SUSPENDED[1]).division = 'Mystery Division';
    const v = buildSupervisorView(data, TODAY).restrictions;
    expect(v.find((r) => r.name === SUSPENDED[0])).toMatchObject({ nights: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], nightKnown: false });
    expect(v.find((r) => r.name === SUSPENDED[1])).toMatchObject({ nights: ALL_NIGHTS, nightKnown: true });
  });

  it('never lists a suspension whose linked case is Charges Dismissed (any case or spacing)', () => {
    for (const outcome of ['Charges Dismissed', '  charges dismissed ']) {
      const data = readAll(makePort({ tabs: tabs() }));
      const s = data.suspensions.find((x) => x.name === SUSPENDED[0])!;
      s.caseId = 'TC-001';
      data.cases.find((c) => c.caseId === 'TC-001')!.outcome = outcome;
      const names = buildSupervisorView(data, TODAY).restrictions.map((r) => r.name);
      expect(names).not.toContain(SUSPENDED[0]);
      expect(names).toContain(SUSPENDED[1]);
    }
  });

  it('recent outcomes: complete cases with a real outcome, never dismissed', () => {
    const { view } = build();
    expect(view.recentOutcomes).toHaveLength(1);
    expect(view.recentOutcomes[0]).toMatchObject({ name: PLAYER_NAMES[5], outcome: 'Life Ban', charge: 'Cheating' });
  });
});

describe('filterRestrictions', () => {
  const mk = (o: Partial<RestrictionDTO>): RestrictionDTO => ({
    name: 'X', role: 'Player', team: 'T', division: 'D', nights: ['Sat'], nightKnown: true, kind: 'suspension', reason: '',
    served: null, weeks: null, returnDate: null, endsThisWeek: false, starts: null, ...o,
  });
  const list = [
    mk({ name: 'Dan Cosgrove', team: 'Hawks', nights: ['Mon', 'Wed'] }),
    mk({ name: 'Dan Cosmo', team: 'Owls', nights: ['Sun'] }),
    mk({ name: 'Dan Cosby', team: 'Wolves', nights: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'], kind: 'venue_ban' }),
    mk({ name: 'Eve Other', team: 'Hawks Juniors', nights: ['Sat'] }),
  ];
  it('keeps people whose nights include the chosen night', () => {
    expect(filterRestrictions(list, '', 'Mon').map((r) => r.name)).toEqual(['Dan Cosgrove', 'Dan Cosby']);
    expect(filterRestrictions(list, '', 'Thu').map((r) => r.name)).toEqual(['Dan Cosby']);
  });
  it('All keeps everyone', () => {
    expect(filterRestrictions(list, '', 'All')).toHaveLength(4);
  });
  it('a query ignores the night', () => {
    expect(filterRestrictions(list, 'dan cos', 'Thu').map((r) => r.name)).toEqual(['Dan Cosgrove', 'Dan Cosmo', 'Dan Cosby']);
  });
  it('trims, ignores case, matches name or team, empty matches all', () => {
    expect(filterRestrictions(list, '  HAWKS ', 'All').map((r) => r.name)).toEqual(['Dan Cosgrove', 'Eve Other']);
    expect(filterRestrictions(list, '   ', 'All')).toHaveLength(4);
  });
});
