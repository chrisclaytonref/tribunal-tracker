import type { Cell } from './port';
import { isDateCell } from './port';

/**
 * Convert a core cell to a value safe to hand to Sheets. Strings get a leading apostrophe so Sheets stores
 * them as literal text: the core never writes formulas on purpose, and user text must not run as one or be
 * coerced into a boolean, number or date. `Utilities` is only touched for {date} cells (Apps Script only).
 */
export function toSheetValue(c: Cell, tz: string): unknown {
  if (isDateCell(c)) return Utilities.parseDate(c.date, tz, 'yyyy-MM-dd');
  if (typeof c === 'string' && c !== '') return "'" + c;
  return c;
}
