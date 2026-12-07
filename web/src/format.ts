const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' -> 'd MMM yyyy' (e.g. '14 Dec 2026'). Null or blank -> an empty string. */
export function formatDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return iso ?? '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Readable labels for suspension states, used wherever a state is shown. */
const STATE_LABELS: Record<string, string> = {
  served: 'Served', in_progress: 'In progress', not_yet: 'Not started', incomplete: 'Details incomplete',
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
  division: 'Division', name: 'Name', role: 'Role', team: 'Team', caseId: 'Case ID',
};
export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}
