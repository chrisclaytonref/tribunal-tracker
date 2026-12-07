import { addDays, daysBetween } from './dates';

export interface SuspensionInput { weeks: number | null; hearingDate: string | null; backdatedTo: string | null }
export type SuspensionState = 'served' | 'in_progress' | 'not_yet' | 'incomplete';
export interface SuspensionCalc {
  state: SuspensionState;
  start: string | null;
  lastDay: string | null;
  returnDate: string | null;
  served: number;
  remaining: number;
  backdateCredit: number | null;
  label: string;
}

export function computeSuspension(s: SuspensionInput, today: string): SuspensionCalc {
  if (s.weeks === null || s.weeks === undefined || !s.hearingDate) {
    return {
      state: 'incomplete', start: null, lastDay: null, returnDate: null,
      served: 0, remaining: 0, backdateCredit: null,
      label: 'Incomplete: missing weeks or hearing date',
    };
  }
  const weeks = s.weeks;
  const start = s.backdatedTo ?? s.hearingDate;
  const lastDay = addDays(start, weeks * 7 - 1);
  const served = Math.min(weeks, Math.max(0, Math.floor(daysBetween(start, today) / 7)));
  const remaining = weeks - served;
  const backdateCredit = s.backdatedTo
    ? Math.min(weeks, Math.max(0, Math.floor(daysBetween(s.backdatedTo, s.hearingDate) / 7)))
    : null;
  const state: SuspensionState = served >= weeks ? 'served' : served > 0 ? 'in_progress' : 'not_yet';
  const label =
    state === 'served' ? 'Served'
    : state === 'in_progress' ? `In progress (${served} of ${weeks} weeks)`
    : `Not yet served (${remaining} weeks to go)`;
  return { state, start, lastDay, returnDate: addDays(lastDay, 1), served, remaining, backdateCredit, label };
}
