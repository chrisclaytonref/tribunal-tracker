import type { SheetData } from './model';
import { computeSuspension } from './suspension';
import { formatLongDate } from './dates';
import { mostSerious } from './charges';
import { sectionLabel } from './views';
import type { PenaltyDTO } from '../../shared/types';

const outcomeIs = (outcome: string, wanted: string): boolean => outcome.trim().toLowerCase() === wanted.toLowerCase();

export function buildPenalties(d: SheetData, today: string): PenaltyDTO[] {
  const out: PenaltyDTO[] = [];

  const dismissed = new Set(d.cases.filter((c) => outcomeIs(c.outcome, 'Charges Dismissed')).map((c) => c.caseId));
  for (const s of d.suspensions) {
    if (s.caseId && dismissed.has(s.caseId)) {
      out.push({
        kind: 'suspension', name: s.name, team: s.team, division: s.division, charge: s.charge,
        from: null, until: null, status: 'Case dismissed: remove this suspension',
        needsDetails: true, caseId: s.caseId, row: s.row,
      });
      continue;
    }
    const calc = computeSuspension(s, today);
    const incomplete = calc.state === 'incomplete';
    out.push({
      kind: 'suspension', name: s.name, team: s.team, division: s.division, charge: s.charge,
      from: calc.start, until: calc.lastDay, status: incomplete ? 'Details incomplete' : calc.label,
      needsDetails: incomplete, caseId: s.caseId, row: s.row,
    });
  }

  for (const c of d.cases) {
    // Charges Dismissed never produces a penalty, even with the venue-ban box ticked.
    if (outcomeIs(c.outcome, 'Charges Dismissed')) continue;
    const base = {
      name: c.name, team: c.team, division: sectionLabel(c.section), charge: mostSerious(c.charges, d.guide),
      caseId: c.caseId, row: null, needsDetails: false,
    };
    if (outcomeIs(c.outcome, 'Life Ban')) {
      out.push({ ...base, kind: 'life_ban', from: c.hearingDate ?? c.received, until: null, status: 'Life ban', needsDetails: !(c.hearingDate ?? c.received) });
    } else if (outcomeIs(c.outcome, 'Good Behaviour Bond')) {
      const from = c.hearingDate ?? c.received;
      if (c.penaltyEnds) {
        out.push({ ...base, kind: 'bond', from, until: c.penaltyEnds, status: `Bond until ${formatLongDate(c.penaltyEnds)}`, needsDetails: from === null });
      } else {
        out.push({ ...base, kind: 'bond', from, until: null, status: 'Bond, end date missing', needsDetails: true });
      }
    } else if (c.ban && c.status !== 'Complete') {
      out.push({
        ...base, kind: 'venue_ban', from: today, until: today,
        status: c.hearingDate ? `Interim: until the hearing on ${formatLongDate(c.hearingDate)}` : 'Interim: until the hearing',
      });
    }
  }

  const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  return out.sort((a, b) =>
    Number(b.needsDetails) - Number(a.needsDetails) || cmp(b.from ?? '', a.from ?? '') || cmp(a.name, b.name));
}
