import { describe, it, expect } from 'vitest';
import { fieldLabel } from '../src/format';

describe('fieldLabel', () => {
  it('names the Penalty Ends field in plain words', () => {
    expect(fieldLabel('penaltyEnds')).toBe('Penalty ends');
  });
});
