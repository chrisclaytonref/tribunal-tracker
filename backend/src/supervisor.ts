import type { SheetData } from './model';
import { computeSuspension } from './suspension';
import { formatLongDate, weekRange } from './dates';
import { sectionLabel } from './views';
import type { CompetitionGroup, Night, OutcomeDTO, RestrictionDTO, SupervisorDTO } from '../../shared/types';

const GROUPS: CompetitionGroup[] = ['Senior (Sun-Thu)', 'Junior Saturday', 'Junior Sunday', 'Junior Tuesday'];
const asGroup = (v: string | undefined): CompetitionGroup | null =>
  GROUPS.find((g) => g === v) ?? null;

const ALL_NIGHTS: Night[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const SENIOR_NIGHTS: Night[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const JUNIOR_NIGHT: Partial<Record<CompetitionGroup, Night>> = {
  'Junior Saturday': 'Sat', 'Junior Sunday': 'Sun', 'Junior Tuesday': 'Tue',
};

const KIND_ORDER = { suspension: 0, venue_ban: 1, life_ban: 2 } as const;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Outcomes are compared trimmed and case-insensitively, so legacy or hand-typed values still match. */
const outcomeIs = (outcome: string, wanted: string): boolean => outcome.trim().toLowerCase() === wanted.toLowerCase();
const isDismissed = (outcome: string): boolean => outcomeIs(outcome, 'Charges Dismissed');
const lower = (s: string): string => s.trim().toLowerCase();

function nightsFor(d: SheetData, division: string, team: string): { nights: Night[]; nightKnown: boolean } {
  const group = asGroup(d.divisions[division]);
  if (group === null) return { nights: [...ALL_NIGHTS], nightKnown: true };
  const junior = JUNIOR_NIGHT[group];
  if (junior) return { nights: [junior], nightKnown: true };
  const listed = d.seniorNights[lower(team)];
  return listed && listed.length > 0
    ? { nights: [...listed], nightKnown: true }
    : { nights: [...SENIOR_NIGHTS], nightKnown: false };
}

export function buildSupervisorView(d: SheetData, today: string): SupervisorDTO {
  const { mon, sun } = weekRange(today);
  const keyed: { r: RestrictionDTO; tie: string }[] = [];
  const dismissedCases = new Set(d.cases.filter((c) => isDismissed(c.outcome)).map((c) => c.caseId));

  for (const s of d.suspensions) {
    const calc = computeSuspension(s, today);
    if (calc.state !== 'in_progress' && calc.state !== 'not_yet') continue;
    // A suspension whose case was dismissed is never shown to supervisors, in any form.
    if (s.caseId && dismissedCases.has(s.caseId)) continue;
    const lastDay = calc.lastDay as string;
    keyed.push({
      tie: String(s.row).padStart(8, '0'),
      r: {
        name: s.name, role: s.role, team: s.team, division: s.division,
        ...nightsFor(d, s.division, s.team),
        kind: 'suspension', reason: s.charge,
        served: calc.served, weeks: s.weeks, returnDate: calc.returnDate,
        endsThisWeek: lastDay >= mon && lastDay <= sun,
        starts: calc.state === 'not_yet' ? calc.start : null,
      },
    });
  }

  for (const c of d.cases) {
    // Charges Dismissed cases are never shown to supervisors, in any form.
    if (isDismissed(c.outcome)) continue;
    const complete = c.status === 'Complete';
    let kind: 'venue_ban' | 'life_ban';
    let reason: string;
    if (outcomeIs(c.outcome, 'Life Ban')) {
      kind = 'life_ban';
      reason = "Life ban: can't take part";
    } else if (c.ban && !complete) {
      kind = 'venue_ban';
      reason = c.hearingDate
        ? `Can't attend any venue until the hearing on ${formatLongDate(c.hearingDate)}`
        : "Can't attend any venue until the hearing";
    } else continue;
    keyed.push({
      tie: c.caseId,
      r: {
        name: c.name, role: c.role, team: c.team, division: sectionLabel(c.section),
        nights: [...ALL_NIGHTS], nightKnown: true, kind, reason, served: null, weeks: null, returnDate: null, endsThisWeek: false, starts: null,
      },
    });
  }

  // By team then name, the way a supervisor checks a team sheet.
  keyed.sort((a, b) =>
    cmp(lower(a.r.team), lower(b.r.team)) || cmp(lower(a.r.name), lower(b.r.name))
    || KIND_ORDER[a.r.kind] - KIND_ORDER[b.r.kind] || cmp(a.tie, b.tie));

  const byCase = new Map(d.suspensions.filter((s) => s.caseId).map((s) => [s.caseId, s]));
  const recentOutcomes: OutcomeDTO[] = d.cases
    .filter((c) => c.status === 'Complete' && c.outcome.trim() !== '' && !isDismissed(c.outcome) && !outcomeIs(c.outcome, 'Good Behaviour Bond'))
    .map((c) => ({ c, when: c.hearingDate ?? c.received ?? '' }))
    .sort((a, b) => cmp(b.when, a.when) || cmp(a.c.caseId, b.c.caseId))
    .slice(0, 20)
    .map(({ c }) => {
      const s = byCase.get(c.caseId);
      return {
        name: c.name,
        charge: c.charges.map((ch) => ch.name).join(', '),
        outcome: c.outcome,
        weeks: s ? s.weeks : null,
        state: s ? computeSuspension(s, today).state : '',
      };
    });

  return { restrictions: keyed.map((k) => k.r), recentOutcomes };
}
