import { describe, it, expect } from 'vitest';
import { addDays, daysBetween, isoDateInZone, weekRange, parseJotformDate, cellToIso } from '../src/dates';

describe('dates', () => {
  it('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('daysBetween is b minus a', () => {
    expect(daysBetween('2026-11-26', '2026-12-07')).toBe(11);
    expect(daysBetween('2026-12-07', '2026-11-26')).toBe(-11);
  });
  it('isoDateInZone uses the Melbourne calendar day', () => {
    expect(isoDateInZone(new Date('2026-12-07T13:30:00Z'), 'Australia/Melbourne')).toBe('2026-12-08');
    expect(isoDateInZone(new Date('2026-12-07T12:30:00Z'), 'Australia/Melbourne')).toBe('2026-12-07');
  });
  it('weekRange returns Monday to Sunday', () => {
    expect(weekRange('2026-12-10')).toEqual({ mon: '2026-12-07', sun: '2026-12-13' });
    expect(weekRange('2026-12-07')).toEqual({ mon: '2026-12-07', sun: '2026-12-13' });
    expect(weekRange('2026-12-13')).toEqual({ mon: '2026-12-07', sun: '2026-12-13' });
  });
  it('parseJotformDate handles MM-DD-YYYY strings, swapped date cells and blanks', () => {
    expect(parseJotformDate('06-21-2026')).toBe('2026-06-21');
    expect(parseJotformDate({ date: '2026-05-07' })).toBe('2026-07-05');
    expect(parseJotformDate('')).toBeNull();
    expect(parseJotformDate(null)).toBeNull();
  });
  it('cellToIso', () => {
    expect(cellToIso({ date: '2026-05-07' })).toBe('2026-05-07');
    expect(cellToIso('2026-05-07')).toBe('2026-05-07');
    expect(cellToIso('7/5/2026')).toBeNull();
    expect(cellToIso(null)).toBeNull();
    expect(cellToIso(5)).toBeNull();
  });
});
