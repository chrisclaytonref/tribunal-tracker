const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' -> 'd MMM yyyy' (e.g. '14 Dec 2026'). Null or blank -> an empty string. */
export function formatDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return iso ?? '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Readable labels for suspension states, used wherever a state is shown. */
const STATE_LABELS: Record<string, string> = {
  served: 'Served', in_progress: 'Serving', not_yet: 'Not started yet', incomplete: 'Details incomplete',
};
export function stateLabel(state: string): string {
  return STATE_LABELS[state] ?? state;
}

/** An ISO timestamp -> its date in Australia/Melbourne as 'd MMM yyyy'. */
export function formatMelbourneDate(timestamp: string): string {
  const t = new Date(timestamp);
  if (Number.isNaN(t.getTime())) return formatDate(timestamp.slice(0, 10));
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  return formatDate(iso);
}

/** Readable names for the fields recorded in the Change Log. */
const FIELD_LABELS: Record<string, string> = {
  ban: 'Venue ban', status: 'Status', hearingDate: 'Hearing date', outcome: 'Outcome', notes: 'Notes',
  weeks: 'Penalty (weeks)', backdatedTo: 'Backdated to', charge: 'Charge', playerNumber: 'Player number',
  division: 'Division', name: 'Name', role: 'Role', team: 'Team', caseId: 'Case ID', penaltyEnds: 'Penalty ends',
};
export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

/** "1 week", "3 weeks". */
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The current time as e.g. "7:02 pm". */
export function clockTime(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
}

/** Today's date in Australia/Melbourne as 'YYYY-MM-DD'. */
export function melbourneToday(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** A suspension's status in a few words: "Starts 10 Dec 2026", "Serving week 2 of 4", "Served". */
export function suspensionStatus(c: { state: string; start: string | null; served: number }, weeks: number | null): string {
  if (c.state === 'in_progress') return `Serving week ${Math.min(weeks ?? 0, c.served + 1)} of ${weeks ?? 0}`;
  if (c.state === 'not_yet' && c.start) return `Starts ${formatDate(c.start)}`;
  return stateLabel(c.state);
}

/** 'YYYY-MM-DD' plus n days. */
export function addDaysIso(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
