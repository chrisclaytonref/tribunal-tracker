import { describe, expect, it } from 'vitest';
import { toSheetValue } from '../src/sheetValues';

const v = (c: Parameters<typeof toSheetValue>[0]) => toSheetValue(c, 'Australia/Melbourne');

describe('toSheetValue', () => {
  it('neutralises formulas', () => {
    expect(v('=IMPORTXML("x")')).toBe("'=IMPORTXML(\"x\")");
    expect(v('+1')).toBe("'+1");
    expect(v('-1')).toBe("'-1");
    expect(v('@x')).toBe("'@x");
  });
  it('stops coercion of booleans, numbers and timestamps', () => {
    expect(v('TRUE')).toBe("'TRUE");
    expect(v('007')).toBe("'007");
    expect(v('2026-12-07T01:02:03.000Z')).toBe("'2026-12-07T01:02:03.000Z");
  });
  it('leaves empty, null, boolean and number alone', () => {
    expect(v('')).toBe('');
    expect(v(null)).toBeNull();
    expect(v(true)).toBe(true);
    expect(v(5)).toBe(5);
  });
});
