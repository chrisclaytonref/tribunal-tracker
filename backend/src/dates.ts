import type { Cell } from './port';
import { isDateCell } from './port';

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const toUtc = (iso: string): number => {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Invalid ISO date: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};
const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso: string, n: number): string => fromUtc(toUtc(iso) + n * DAY_MS);

/** b − a in whole days (UTC arithmetic on date-only values). */
export const daysBetween = (a: string, b: string): number => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

export function isoDateInZone(instant: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

export function weekRange(today: string): { mon: string; sun: string } {
  const dow = new Date(toUtc(today)).getUTCDay(); // 0 = Sunday
  const mon = addDays(today, -((dow + 6) % 7));
  return { mon, sun: addDays(mon, 6) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' -> 'd MMM yyyy' (e.g. '14 Dec 2026'), the format people see. */
export function formatLongDate(iso: string): string {
  const m = ISO.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function cellToIso(c: Cell): string | null {
  if (isDateCell(c)) return c.date;
  if (typeof c === 'string' && ISO.test(c)) return c;
  return null;
}

/**
 * Jotform sends MM-DD-YYYY, which an Australian-locale sheet may read as DD-MM.
 * A string 'MM-DD-YYYY' is converted directly; a date cell was mis-read, so day and month are swapped back.
 */
export function parseJotformDate(c: Cell): string | null {
  if (typeof c === 'string') {
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(c.trim());
    if (m) return `${m[3]}-${m[1]}-${m[2]}`;
    return ISO.test(c.trim()) ? c.trim() : null;
  }
  if (isDateCell(c)) {
    const m = ISO.exec(c.date);
    if (!m) return null;
    const [, y, a, b] = m;
    // Cannot swap when the day part is not a valid month; keep as is.
    return Number(b) <= 12 ? `${y}-${b}-${a}` : c.date;
  }
  return null;
}
